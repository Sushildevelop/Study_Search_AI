"""The chat stream contract the web app relies on: real stage events, streamed tokens, a validated final
message with citation excerpts, and well-formed SSE framing."""

from datetime import datetime, timezone
import json

from fastapi import HTTPException
import pytest

from app.agents.state import AgentState
from app.rag.schemas import RetrievalCitation
from app.schemas.usage import UsageStatusResponse
from app.services import chat as chat_service
from tests.integration.conftest import bearer, register_and_verify


class FakeOrchestrator:
    async def run(self, question, *, history=None, on_event=None, **filters):
        for stage in ("understanding", "searching", "checking", "writing"):
            await on_event("stage", {"stage": stage})
        for piece in ("Plants make ", "food [1]."):
            await on_event("token", {"text": piece})
        citation = RetrievalCitation(index=1, chunk_id="c1", document_id="d1", book_id="b1", book_name="Science",
                                     chapter_name="Life Processes", page_number=95, page_end=96, score=0.03,
                                     content="Green plants make their own food by photosynthesis.")
        return AgentState(question=question, language="en", answer="Plants make food [1].", citations=[citation], grounded=True)


class FakeUsage:
    quota_exceeded = False

    async def reserve(self, user, *, session_id=None):
        if FakeUsage.quota_exceeded:
            raise HTTPException(429, {"code": "DAILY_AI_QUOTA_EXCEEDED", "message": "Daily AI question limit reached."})
        return "usage-1", UsageStatusResponse(used=1, limit=50, remaining=49, reset_at=datetime.now(timezone.utc))

    async def complete(self, *args, **kwargs):
        return None

    async def fail(self, *args, **kwargs):
        return None


@pytest.fixture
def fake_ai(monkeypatch):
    FakeUsage.quota_exceeded = False
    monkeypatch.setattr(chat_service, "AgenticRAGOrchestrator", FakeOrchestrator)
    monkeypatch.setattr(chat_service, "UsageService", FakeUsage)


def parse_sse(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


async def _session(client, mailbox, email="stream@example.com"):
    auth = await register_and_verify(client, mailbox, email)
    headers = bearer(auth["access_token"])
    response = await client.post("/api/v1/chat/sessions", json={"title": "Photosynthesis", "class_level": 10}, headers=headers)
    assert response.status_code == 200, response.text
    return headers, response.json()["id"]


async def test_stream_sends_real_stages_tokens_then_the_final_message(client, mailbox, fake_ai):
    headers, session_id = await _session(client, mailbox)
    response = await client.post(f"/api/v1/chat/sessions/{session_id}/messages/stream", json={"content": "How do plants make food?"}, headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = parse_sse(response.text)
    names = [name for name, _ in events]
    assert names == ["start", "stage", "stage", "stage", "stage", "token", "token", "done"]
    assert [data["stage"] for name, data in events if name == "stage"] == ["understanding", "searching", "checking", "writing"]
    assert "".join(data["text"] for name, data in events if name == "token") == "Plants make food [1]."

    done = events[-1][1]
    assistant = done["assistant_message"]
    assert assistant["content"] == "Plants make food [1]." and assistant["grounded"] is True
    citation = assistant["citations"][0]
    assert (citation["index"], citation["page_number"], citation["page_end"]) == (1, 95, 96)
    assert citation["excerpt"].startswith("Green plants make their own food")
    assert done["quota"]["remaining"] == 49
    assert done["user_message"]["content"] == "How do plants make food?"

    history = await client.get(f"/api/v1/chat/sessions/{session_id}/messages", headers=headers)
    assert [m["role"] for m in history.json()["items"]] == ["user", "assistant"]
    assert history.json()["items"][1]["citations"][0]["excerpt"]


async def test_quota_error_is_an_error_event_not_a_broken_stream(client, mailbox, fake_ai):
    headers, session_id = await _session(client, mailbox, "quota@example.com")
    FakeUsage.quota_exceeded = True
    response = await client.post(f"/api/v1/chat/sessions/{session_id}/messages/stream", json={"content": "Question?"}, headers=headers)
    events = parse_sse(response.text)
    assert [name for name, _ in events] == ["start", "error"]
    assert events[1][1]["status_code"] == 429
    assert events[1][1]["detail"]["code"] == "DAILY_AI_QUOTA_EXCEEDED"


async def test_malformed_session_id_is_404_not_500(client, mailbox, fake_ai):
    headers, _ = await _session(client, mailbox, "badid@example.com")
    for path in ("/messages", "/messages/stream"):
        method = client.get if path == "/messages" else client.post
        kwargs = {} if path == "/messages" else {"json": {"content": "q"}}
        response = await method(f"/api/v1/chat/sessions/not-an-id{path}", headers=headers, **kwargs)
        assert response.status_code == 404


async def test_malformed_message_id_feedback_is_404_not_500(client, mailbox, fake_ai):
    headers, _ = await _session(client, mailbox, "badfeedback@example.com")
    response = await client.post("/api/v1/chat/messages/not-an-id/feedback", json={"value": "positive"}, headers=headers)
    assert response.status_code == 404
