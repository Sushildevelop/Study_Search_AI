"""Mistake checks over the API: upload → background check → report, the daily allowance with refunds,
free cached re-checks, retries, ownership, page images, disputes and deletion."""

from datetime import date, datetime, timezone
import io

from PIL import Image
import pytest

from app.core.config import settings
from app.mistakes.detector import DetectorError
from app.mistakes.schemas import SheetReading, SheetReview
from app.models.mistakes import MistakeCheck
from app.schemas.mistakes import CheckAllowanceResponse
from app.services import mistake_checks as service_module
from app.services.mistake_checks import CheckQuotaExceeded
from tests.integration.conftest import bearer, register_and_verify
from tests.unit.mistakes.test_report import READING


class FakeAllowance:
    events: list[str] = []
    limit = 3
    used = 0

    def _status(self):
        return CheckAllowanceResponse(used=FakeAllowance.used, limit=self.limit, remaining=self.limit - FakeAllowance.used,
                                      reset_at=datetime.now(timezone.utc))

    async def status(self, user):
        return self._status()

    async def reserve(self, user):
        if FakeAllowance.used >= self.limit:
            raise CheckQuotaExceeded("You've used all 3 answer checks for today.")
        FakeAllowance.used += 1
        FakeAllowance.events.append("reserve")
        return date.today(), self._status()

    async def refund(self, user_id, day):
        FakeAllowance.used -= 1
        FakeAllowance.events.append("refund")


class FakeDetector:
    fail_next = False
    read_calls = 0
    review_calls = 0

    async def read(self, pages, *, hint, stats):
        FakeDetector.read_calls += 1
        FakeDetector.last_pages, FakeDetector.last_hint = pages, hint
        stats.calls += 1
        stats.model_name = "fake-vision"
        if FakeDetector.fail_next:
            FakeDetector.fail_next = False
            raise DetectorError("provider down")
        return SheetReading.model_validate(READING)

    async def review(self, reading, *, checks, evidence, language, hint, stats):
        FakeDetector.review_calls += 1
        FakeDetector.last_checks = checks
        stats.calls += 1
        return SheetReview.model_validate({
            "questions": [{"id": "q1", "topic": "Area of a rectangle", "verdict": "incorrect", "marks_awarded": 1, "marks_total": 3,
                           "reference_steps": ["7 × 3 = 21"], "reference_answer": "26 cm²"}],
            "findings": [{"question_id": "q1", "step_id": "q1s1", "category": "calculation", "title": "7 × 3 is 21"}],
            "summary": "Nearly there.",
        })


@pytest.fixture(autouse=True)
def fakes(monkeypatch, tmp_path):
    FakeAllowance.events, FakeAllowance.used = [], 0
    FakeDetector.fail_next, FakeDetector.read_calls, FakeDetector.review_calls = False, 0, 0
    monkeypatch.setattr(service_module, "CheckAllowance", FakeAllowance)
    monkeypatch.setattr(service_module, "MistakeDetector", FakeDetector)
    monkeypatch.setattr(settings, "mistake_storage_path", str(tmp_path / "mistakes"))

    async def no_rate_limit(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.routes.mistakes.enforce_rate_limit", no_rate_limit)


def png(color=(250, 250, 250)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (1200, 1600), color).save(buffer, format="PNG")
    return buffer.getvalue()


async def upload(client, headers, files=None, **form):
    files = files or [("files", ("page1.png", png(), "image/png"))]
    return await client.post("/api/v1/mistakes/checks", headers=headers, files=files, data=form)


async def learner(client, mailbox, email="checker@example.com"):
    return bearer((await register_and_verify(client, mailbox, email))["access_token"])


async def test_upload_runs_the_check_and_returns_a_pinned_report(client, mailbox):
    headers = await learner(client, mailbox)
    response = await upload(client, headers, subject="Mathematics", class_level="8", note="Area question")
    assert response.status_code == 202, response.text
    accepted = response.json()
    assert accepted["status"] == "queued" and accepted["allowance"]["used"] == 1 and accepted["cached"] is False
    assert accepted["page_sizes"] == [{"width": 768, "height": 1024}]

    body = (await client.get(f"/api/v1/mistakes/checks/{accepted['id']}", headers=headers)).json()
    assert body["status"] == "ready", body
    assert body["title"] == "Area of a rectangle" and body["subject"] == "mathematics" and body["class_level"] == 8
    assert body["score"] == 33 and body["finding_count"] == 1
    finding = body["report"]["findings"][0]
    assert finding["verified_by"] == "calculation" and finding["first_error"] is True and finding["box"] == [60, 120, 900, 180]
    assert body["report"]["stats"]["lines_checked"] == 2
    # One vision read with the student's hints, then a text review that saw the checker results.
    assert FakeDetector.read_calls == 1 and FakeDetector.review_calls == 1
    assert "Class 8" in FakeDetector.last_hint and "Area question" in FakeDetector.last_hint
    assert FakeDetector.last_pages[0].startswith("data:image/jpeg;base64,")
    assert {(c.step_id, c.ok) for c in FakeDetector.last_checks} == {("q1s1", False), ("q1s2", True)}
    stored = await MistakeCheck.get(accepted["id"])
    assert stored.model_calls == 2 and stored.charged_on is not None

    listing = (await client.get("/api/v1/mistakes/checks", headers=headers)).json()
    assert listing["total"] == 1 and listing["items"][0]["score"] == 33

    image = (await client.get(f"/api/v1/mistakes/checks/{accepted['id']}/pages/1", headers=headers)).json()
    assert image["data_url"].startswith("data:image/jpeg;base64,")
    assert (await client.get(f"/api/v1/mistakes/checks/{accepted['id']}/pages/2", headers=headers)).status_code == 404


async def test_same_upload_again_is_free_and_returns_the_stored_report(client, mailbox):
    headers = await learner(client, mailbox)
    first = (await upload(client, headers)).json()
    again = await upload(client, headers)
    assert again.status_code == 202
    assert again.json()["id"] == first["id"] and again.json()["cached"] is True and again.json()["allowance"] is None
    assert FakeAllowance.events == ["reserve"] and FakeDetector.read_calls == 1
    # A different note is a different check.
    other = (await upload(client, headers, note="Question 4")).json()
    assert other["id"] != first["id"] and FakeAllowance.events == ["reserve", "reserve"]


async def test_failed_check_is_refunded_and_can_be_retried(client, mailbox):
    headers = await learner(client, mailbox)
    FakeDetector.fail_next = True
    accepted = (await upload(client, headers)).json()
    failed = (await client.get(f"/api/v1/mistakes/checks/{accepted['id']}", headers=headers)).json()
    assert failed["status"] == "failed" and failed["error"] == "failed"
    assert FakeAllowance.events == ["reserve", "refund"] and FakeAllowance.used == 0

    retried = await client.post(f"/api/v1/mistakes/checks/{accepted['id']}/retry", headers=headers)
    assert retried.status_code == 202
    ready = (await client.get(f"/api/v1/mistakes/checks/{accepted['id']}", headers=headers)).json()
    assert ready["status"] == "ready" and FakeAllowance.used == 1
    again = await client.post(f"/api/v1/mistakes/checks/{accepted['id']}/retry", headers=headers)
    assert again.status_code == 409 and again.json()["code"] == "check_not_failed"


async def test_daily_allowance_blocks_before_any_ai_cost(client, mailbox):
    headers = await learner(client, mailbox)
    for shade in range(3):
        files = [("files", ("p.png", png((200 + shade, 200, 200)), "image/png"))]
        assert (await upload(client, headers, files)).status_code == 202
    blocked = await upload(client, headers, [("files", ("p.png", png((10, 10, 10)), "image/png"))])
    assert blocked.status_code == 429 and blocked.json()["code"] == "mistake_check_quota_exceeded"
    assert FakeDetector.read_calls == 3


async def test_bad_uploads_are_rejected_without_charging(client, mailbox):
    headers = await learner(client, mailbox)
    gif = await upload(client, headers, [("files", ("a.gif", b"GIF89a" + b"0" * 50, "image/gif"))])
    assert gif.status_code == 415 and gif.json()["code"] == "unsupported_file_type"
    empty = await upload(client, headers, [("files", ("a.png", b"", "image/png"))])
    assert empty.status_code == 422 and empty.json()["code"] == "empty_file"
    many = [("files", (f"{n}.png", png(), "image/png")) for n in range(settings.mistake_max_pages + 1)]
    assert (await upload(client, headers, many)).status_code == 422
    assert FakeAllowance.events == []


async def test_checks_are_private_and_can_be_disputed_and_deleted(client, mailbox):
    owner = await learner(client, mailbox)
    stranger = await learner(client, mailbox, "stranger@example.com")
    check_id = (await upload(client, owner)).json()["id"]

    for path in (f"/api/v1/mistakes/checks/{check_id}", f"/api/v1/mistakes/checks/{check_id}/pages/1", "/api/v1/mistakes/checks/not-an-id"):
        assert (await client.get(path, headers=stranger)).status_code == 404
    assert (await client.get("/api/v1/mistakes/checks", headers=stranger)).json()["total"] == 0

    disputed = await client.post(f"/api/v1/mistakes/checks/{check_id}/findings/f1/feedback", headers=owner, json={"disputed": True})
    assert disputed.status_code == 200 and disputed.json()["report"]["findings"][0]["disputed"] is True
    missing = await client.post(f"/api/v1/mistakes/checks/{check_id}/findings/f9/feedback", headers=owner, json={"disputed": True})
    assert missing.status_code == 404

    assert (await client.delete(f"/api/v1/mistakes/checks/{check_id}", headers=stranger)).status_code == 404
    assert (await client.delete(f"/api/v1/mistakes/checks/{check_id}", headers=owner)).status_code == 204
    assert (await client.get(f"/api/v1/mistakes/checks/{check_id}", headers=owner)).status_code == 404


async def test_allowance_endpoint_and_auth(client, mailbox):
    assert (await client.get("/api/v1/mistakes/allowance")).status_code == 401
    headers = await learner(client, mailbox)
    body = (await client.get("/api/v1/mistakes/allowance", headers=headers)).json()
    assert body["limit"] == 3 and body["remaining"] == 3
