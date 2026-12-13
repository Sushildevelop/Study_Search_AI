"""Animated explainers over the API: generated once and charged once, cached replays, refunds on failure,
grounding and ownership rules, and the in-progress lock."""

from datetime import datetime, timezone

import pytest

from app.animation.explainer import ExplainerGenerationError, GeneratedExplainer
from app.animation.storyboard import Storyboard
from app.models.chat import ChatMessage, ChatMessageRole, ExplainerStatus, MessageExplainer
from app.schemas.usage import UsageStatusResponse
from app.services import explainers as explainer_service
from tests.integration.conftest import bearer, register_and_verify
from tests.unit.animation.test_explainer_generator import VALID


class FakeUsage:
    events: list[str] = []

    async def reserve(self, user, *, session_id=None):
        FakeUsage.events.append("reserve")
        return "usage-1", UsageStatusResponse(used=3, limit=50, remaining=47, reset_at=datetime.now(timezone.utc))

    async def complete(self, *args, **kwargs):
        FakeUsage.events.append("complete")

    async def fail(self, *args, **kwargs):
        FakeUsage.events.append("fail")


class FakeGenerator:
    fail_next = False
    calls = 0

    async def generate(self, **kwargs):
        FakeGenerator.calls += 1
        FakeGenerator.last = kwargs
        if FakeGenerator.fail_next:
            FakeGenerator.fail_next = False
            raise ExplainerGenerationError("boom")
        return GeneratedExplainer(storyboard=Storyboard.model_validate(VALID), model_name="fake", latency_ms=5, repaired=False)


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    FakeUsage.events = []
    FakeGenerator.calls = 0
    FakeGenerator.fail_next = False
    monkeypatch.setattr(explainer_service, "UsageService", FakeUsage)
    monkeypatch.setattr(explainer_service, "ExplainerGenerator", FakeGenerator)

    async def no_rate_limit(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.routes.chat.enforce_rate_limit", no_rate_limit)


async def _answer(client, mailbox, email="learner@example.com", *, cited=True):
    auth = await register_and_verify(client, mailbox, email)
    headers = bearer(auth["access_token"])
    session = (await client.post("/api/v1/chat/sessions", json={"title": "Photosynthesis"}, headers=headers)).json()
    from beanie import PydanticObjectId

    session_id = PydanticObjectId(session["id"])
    user_id = (await client.get("/api/v1/auth/me", headers=headers)).json()["id"]
    await ChatMessage(session_id=session_id, user_id=user_id, role=ChatMessageRole.USER, content="How do plants make food?", sequence=1).insert()
    citations = [{"index": 1, "chunk_id": "c1", "book_name": "Science", "chapter_name": "Life Processes", "page_number": 95,
                  "score": 0.03, "content": "Plants use carbon dioxide and water."}] if cited else []
    answer = await ChatMessage(session_id=session_id, user_id=user_id, role=ChatMessageRole.ASSISTANT,
                               content="Plants make food by photosynthesis [1].", sequence=2, grounded=cited,
                               citations=citations).insert()
    return headers, session["id"], str(answer.id)


async def test_first_request_generates_and_charges_then_replays_are_free(client, mailbox):
    headers, session_id, message_id = await _answer(client, mailbox)

    assert (await client.get(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)).status_code == 404

    first = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["charged"] is True and body["quota"]["remaining"] == 47
    assert body["storyboard"]["title"] == "How plants make food"
    assert [scene["visual"]["kind"] for scene in body["storyboard"]["scenes"]] == ["breakdown", "equation", "keyfact"]
    assert FakeUsage.events == ["reserve", "complete"]
    # The model saw the student's question and the cited passage.
    assert FakeGenerator.last["question"] == "How do plants make food?"
    assert FakeGenerator.last["passages"][0].content == "Plants use carbon dioxide and water."

    again = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert again.json()["charged"] is False and FakeGenerator.calls == 1
    replay = await client.get(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert replay.status_code == 200 and replay.json()["storyboard"] == body["storyboard"]

    history = (await client.get(f"/api/v1/chat/sessions/{session_id}/messages", headers=headers)).json()["items"]
    assert [item["has_explainer"] for item in history] == [False, True]


async def test_failure_refunds_the_question_and_can_be_retried(client, mailbox):
    headers, _, message_id = await _answer(client, mailbox)
    FakeGenerator.fail_next = True

    failed = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert failed.status_code == 503 and failed.json()["code"] == "explainer_failed"
    assert FakeUsage.events == ["reserve", "fail"]

    retried = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert retried.status_code == 200, retried.text
    assert (await MessageExplainer.find_one()).status == ExplainerStatus.READY


async def test_answers_without_sources_get_no_explainer(client, mailbox):
    headers, _, message_id = await _answer(client, mailbox, cited=False)
    response = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert response.status_code == 409 and response.json()["code"] == "explainer_unavailable"
    assert FakeUsage.events == []


async def test_other_learners_answers_are_not_found(client, mailbox):
    _, _, message_id = await _answer(client, mailbox)
    other = await register_and_verify(client, mailbox, "other@example.com")
    response = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=bearer(other["access_token"]))
    assert response.status_code == 404
    malformed = await client.get("/api/v1/chat/messages/not-an-id/explainer", headers=bearer(other["access_token"]))
    assert malformed.status_code == 404


async def test_a_running_generation_blocks_a_second_one(client, mailbox):
    headers, _, message_id = await _answer(client, mailbox)
    message = await ChatMessage.get(message_id)
    await MessageExplainer(message_id=message.id, session_id=message.session_id, user_id=message.user_id).insert()

    response = await client.post(f"/api/v1/chat/messages/{message_id}/explainer", headers=headers)
    assert response.status_code == 409 and response.json()["code"] == "explainer_in_progress"
    assert FakeGenerator.calls == 0
