"""Staff workspace (quality overview, review queue, learners) and the learner's own insights, from seeded data."""

from datetime import timedelta

from beanie import PydanticObjectId

from app.core.clock import utc_now
from app.core.security import hash_password
from app.models.auth import RoleName, User, UserStatus
from app.models.billing import PlanCode, Subscription, SubscriptionStatus
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, MessageExplainer, MessageFeedback, ExplainerStatus
from app.models.ncert import IngestionJob, IngestionStatus, NCERTBook
from app.models.usage import AIUsage, AIUsageStatus, DailyUserUsage
from app.services.learning_insights import compute_streak
from tests.integration.conftest import PASSWORD, admin_token, bearer, login, register_and_verify


async def _staff_token(client) -> str:
    await User(email="staff@example.com", password_hash=hash_password(PASSWORD), full_name="Meera Staff",
               role_name=RoleName.STAFF, status=UserStatus.ACTIVE, email_verified=True).insert()
    return (await login(client, "staff@example.com"))["access_token"]


async def _learner(client, mailbox, email: str) -> tuple[dict, User]:
    auth = await register_and_verify(client, mailbox, email)
    return bearer(auth["access_token"]), await User.find_one(User.email == email)


async def _conversation(user: User, *, grounded: bool, chapter: str, rating: str | None = None, days_ago: int = 0) -> ChatMessage:
    at = utc_now() - timedelta(days=days_ago)
    session = await ChatSession(user_id=str(user.id), title=f"About {chapter}", last_message_at=at).insert()
    await ChatMessage(session_id=session.id, user_id=str(user.id), role=ChatMessageRole.USER,
                      content=f"Explain {chapter}", sequence=1, created_at=at).insert()
    answer = await ChatMessage(
        session_id=session.id, user_id=str(user.id), role=ChatMessageRole.ASSISTANT, content=f"{chapter} answer [1]",
        sequence=2, grounded=grounded, latency_ms=1500, created_at=at, language="en",
        citations=[{"index": 1, "chunk_id": "c", "book_name": "Science", "chapter_name": chapter, "page_number": 10,
                    "score": 0.1, "content": "x"}] if grounded else [],
    ).insert()
    if rating:
        await MessageFeedback(message_id=answer.id, session_id=session.id, user_id=str(user.id), value=rating,
                              reason="Wrong page", created_at=at).insert()
    return answer


async def _questions(user: User, days_ago_list: list[int]) -> None:
    for index, days_ago in enumerate(days_ago_list):
        at = utc_now() - timedelta(days=days_ago)
        await AIUsage(user_id=str(user.id), usage_date=at.date(), request_id=f"{user.email}-{index}",
                      status=AIUsageStatus.COMPLETED, created_at=at).insert()


async def test_staff_overview_reports_quality_and_workload(client, mailbox):
    _, asha = await _learner(client, mailbox, "asha@example.com")
    await _conversation(asha, grounded=True, chapter="Life Processes")
    await _conversation(asha, grounded=True, chapter="Life Processes", rating="positive")
    await _conversation(asha, grounded=False, chapter="Light", rating="negative")
    await _questions(asha, [0, 0, 1, 10])
    await DailyUserUsage(user_id=str(asha.id), usage_date=utc_now().date(), ai_questions_used=50, ai_question_limit=50).insert()
    book = await NCERTBook(name="Science 10", code="SCI10", class_level=10, subject="Science", language="en", version="1").insert()
    await IngestionJob(book_id=book.id, status=IngestionStatus.FAILED, error_message="Scanned PDF").insert()
    token = await _staff_token(client)

    response = await client.get("/api/v1/staff/overview", params={"range": "7d"}, headers=bearer(token))
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["questions"] == {"current": 3, "previous": 1}
    assert data["grounded_rate"]["current"] == round(2 / 3, 4)
    assert data["open_reviews"] == 1 and data["learners_at_limit_today"] == 1
    assert len(data["series"]) == 7 and sum(day["negative_feedback"] for day in data["series"]) == 1
    assert data["topics"][0] == {"book": "Science", "chapter": "Life Processes", "questions": 2}
    assert data["review_preview"][0]["question"] == "Explain Light"
    assert data["ingestion"]["jobs"]["failed"] == 1
    assert data["ingestion"]["recent_failures"][0]["book_name"] == "Science 10"


async def test_review_queue_resolution_and_reopen_on_rerating(client, mailbox):
    headers, asha = await _learner(client, mailbox, "asha@example.com")
    answer = await _conversation(asha, grounded=False, chapter="Light", rating="negative")
    token = await _staff_token(client)

    queue = (await client.get("/api/v1/staff/reviews", headers=bearer(token))).json()
    assert queue["open_total"] == 1
    item = queue["items"][0]
    assert item["learner_email"] == "asha@example.com" and item["answer"] == "Light answer [1]"
    assert item["reason"] == "Wrong page" and item["resolution"] is None

    resolved = await client.post(f"/api/v1/staff/reviews/{item['id']}", json={"resolution": "resolved", "note": "Fixed chapter mapping"},
                                 headers=bearer(token))
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["reviewed_by_name"] == "Meera Staff"
    assert (await client.get("/api/v1/staff/reviews", headers=bearer(token))).json()["open_total"] == 0
    done = (await client.get("/api/v1/staff/reviews", params={"status": "resolved"}, headers=bearer(token))).json()
    assert done["items"][0]["review_note"] == "Fixed chapter mapping"

    # Rating the answer again puts it back in the queue.
    await client.post(f"/api/v1/chat/messages/{answer.id}/feedback", json={"value": "negative"}, headers=headers)
    assert (await client.get("/api/v1/staff/reviews", headers=bearer(token))).json()["open_total"] == 1
    # The learner's own rating comes back with their chat history, so the UI shows it after a reload.
    history = (await client.get(f"/api/v1/chat/sessions/{answer.session_id}/messages", headers=headers)).json()["items"]
    assert [item["feedback"] for item in history] == [None, "negative"]

    missing = await client.post(f"/api/v1/staff/reviews/{PydanticObjectId()}", json={"resolution": "dismissed"}, headers=bearer(token))
    assert missing.status_code == 404


async def test_staff_endpoints_reject_customers(client, mailbox):
    headers, _ = await _learner(client, mailbox, "asha@example.com")
    for path in ("/api/v1/staff/overview", "/api/v1/staff/reviews", "/api/v1/staff/learners"):
        assert (await client.get(path, headers=headers)).status_code == 403


async def test_learner_list_with_activity_plan_and_ranking(client, mailbox):
    _, asha = await _learner(client, mailbox, "asha@example.com")
    _, ravi = await _learner(client, mailbox, "ravi@example.com")
    await _questions(asha, [0])
    await _questions(ravi, [0, 1, 2, 20])
    await Subscription(user_id=str(ravi.id), plan_code=PlanCode.PRO, provider_subscription_id="sub_ravi0001",
                       provider_plan_id="p", status=SubscriptionStatus.ACTIVE, amount_paise=10000, currency="INR",
                       access_until=utc_now() + timedelta(days=10)).insert()
    token = await admin_token(client)  # admins hold every staff permission

    active = (await client.get("/api/v1/staff/learners", params={"sort": "active"}, headers=bearer(token))).json()
    assert [row["email"] for row in active["items"]] == ["ravi@example.com", "asha@example.com"]
    ravi_row = active["items"][0]
    assert ravi_row["plan"] == "pro" and ravi_row["questions_7d"] == 3 and ravi_row["questions_30d"] == 4

    searched = (await client.get("/api/v1/staff/learners", params={"q": "ASHA"}, headers=bearer(token))).json()
    assert searched["total"] == 1 and searched["items"][0]["plan"] == "free"


async def test_learner_insights(client, mailbox):
    headers, asha = await _learner(client, mailbox, "asha@example.com")
    await _questions(asha, [0, 1, 1, 2, 5, 9])
    answer = await _conversation(asha, grounded=True, chapter="Life Processes")
    await _conversation(asha, grounded=False, chapter="Light")
    await MessageExplainer(message_id=answer.id, session_id=answer.session_id, user_id=str(asha.id),
                           status=ExplainerStatus.READY).insert()

    response = await client.get("/api/v1/usage/insights", headers=headers)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["streak"] == {"current": 3, "longest": 3, "active_today": True}
    assert data["questions_total"] == 6 and data["week"] == {"current": 5, "previous": 1}
    assert data["chats_total"] == 2 and data["explainers_total"] == 1
    assert data["grounded_rate"] == 0.5
    assert len(data["activity"]) == 84 and data["activity"][-1]["questions"] == 1
    assert data["topics"] == [{"book": "Science", "chapter": "Life Processes", "questions": 1}]
    assert len(data["recent_sessions"]) == 2


def test_streak_survives_until_the_day_ends():
    today = utc_now().date()
    days = {today - timedelta(days=offset) for offset in (1, 2, 3, 7, 8)}
    assert compute_streak(days, today).model_dump() == {"current": 3, "longest": 3, "active_today": False}
    assert compute_streak(set(), today).current == 0
    assert compute_streak({today - timedelta(days=2)}, today).current == 0
