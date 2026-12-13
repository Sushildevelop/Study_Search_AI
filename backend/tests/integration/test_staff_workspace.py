"""Admin view of staff members: listing with review counts, one member's workspace, access control and auditing."""

from datetime import timedelta

from app.core.clock import utc_now
from app.core.security import hash_password
from app.models.auth import AuditLog, RoleName, User, UserStatus
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, MessageFeedback, MessageFeedbackValue, ReviewResolution
from tests.integration.conftest import PASSWORD, admin_token, bearer, login, register_and_verify


async def _staff(email: str, name: str) -> User:
    return await User(email=email, password_hash=hash_password(PASSWORD), full_name=name, role_name=RoleName.STAFF,
                      status=UserStatus.ACTIVE, email_verified=True).insert()


async def _rating(learner: User, *, reviewer: User | None, resolution: ReviewResolution | None, days_ago: int) -> None:
    now = utc_now()
    session = await ChatSession(user_id=str(learner.id), title="Light", last_message_at=now).insert()
    await ChatMessage(session_id=session.id, user_id=str(learner.id), role=ChatMessageRole.USER, content="Why is the sky blue?",
                      sequence=1).insert()
    answer = await ChatMessage(session_id=session.id, user_id=str(learner.id), role=ChatMessageRole.ASSISTANT,
                               content="Because of scattering.", sequence=2, grounded=True, language="en").insert()
    reviewed_at = now - timedelta(days=days_ago)
    await MessageFeedback(
        message_id=answer.id, session_id=session.id, user_id=str(learner.id), value=MessageFeedbackValue.NEGATIVE,
        resolution=resolution, reviewed_by=str(reviewer.id) if reviewer else None,
        reviewed_at=reviewed_at if reviewer else None, created_at=reviewed_at - timedelta(hours=2),
    ).insert()


async def _seed(client, mailbox) -> tuple[User, User, dict]:
    auth = await register_and_verify(client, mailbox, "asha@example.com")
    learner = await User.find_one(User.email == "asha@example.com")
    meera = await _staff("meera@example.com", "Meera Staff")
    ravi = await _staff("ravi@example.com", "Ravi Staff")
    for days_ago, resolution in [(0, ReviewResolution.RESOLVED), (1, ReviewResolution.RESOLVED), (2, ReviewResolution.DISMISSED), (10, ReviewResolution.RESOLVED)]:
        await _rating(learner, reviewer=meera, resolution=resolution, days_ago=days_ago)
    await _rating(learner, reviewer=ravi, resolution=ReviewResolution.DISMISSED, days_ago=40)
    await _rating(learner, reviewer=None, resolution=None, days_ago=0)  # still open
    await AuditLog(actor_user_id=str(meera.id), action="staff.review_resolved", target_type="message_feedback").insert()
    return meera, ravi, bearer(auth["access_token"])


async def test_admin_lists_staff_with_review_counts(client, mailbox):
    meera, ravi, _ = await _seed(client, mailbox)
    token = await admin_token(client)

    response = await client.get("/api/v1/admin/staff-members", headers=bearer(token))
    assert response.status_code == 200, response.text
    rows = {row["email"]: row for row in response.json()["items"]}
    assert set(rows) == {"meera@example.com", "ravi@example.com"}  # staff only, not learners or admins
    assert (rows["meera@example.com"]["reviews_7d"], rows["meera@example.com"]["reviews_30d"], rows["meera@example.com"]["reviews_total"]) == (3, 4, 4)
    assert (rows["ravi@example.com"]["reviews_7d"], rows["ravi@example.com"]["reviews_total"]) == (0, 1)

    searched = (await client.get("/api/v1/admin/staff-members", params={"q": "RAVI"}, headers=bearer(token))).json()
    assert searched["total"] == 1 and searched["items"][0]["user_id"] == str(ravi.id)


async def test_admin_opens_one_staff_members_workspace(client, mailbox):
    meera, _, _ = await _seed(client, mailbox)
    token = await admin_token(client)

    response = await client.get(f"/api/v1/admin/staff-members/{meera.id}/workspace", headers=bearer(token))
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["member"]["email"] == "meera@example.com"
    stats = data["stats"]
    assert (stats["reviews_total"], stats["resolved_total"], stats["dismissed_total"]) == (4, 3, 1)
    assert stats["week"] == {"current": 3, "previous": 1}
    assert stats["streak"]["current"] == 3 and stats["open_queue"] == 1
    assert stats["avg_review_hours"] == 2.0
    assert len(data["activity"]) == 84 and data["activity"][-1]["questions"] == 1
    assert len(data["recent_reviews"]) == 4 and data["recent_reviews"][0]["reviewed_by_name"] == "Meera Staff"
    assert [entry["action"] for entry in data["recent_actions"]] == ["staff.review_resolved"]

    audit = await AuditLog.find_one(AuditLog.action == "admin.staff_workspace_viewed")
    assert audit is not None and audit.target_id == str(meera.id)


async def test_staff_workspace_is_admin_only_and_staff_only(client, mailbox):
    meera, _, learner_headers = await _seed(client, mailbox)
    url = f"/api/v1/admin/staff-members/{meera.id}/workspace"

    assert (await client.get(url, headers=learner_headers)).status_code == 403
    staff_token = (await login(client, "meera@example.com"))["access_token"]
    assert (await client.get(url, headers=bearer(staff_token))).status_code == 403
    assert (await client.get("/api/v1/admin/staff-members", headers=bearer(staff_token))).status_code == 403

    token = await admin_token(client)
    learner = await User.find_one(User.email == "asha@example.com")
    assert (await client.get(f"/api/v1/admin/staff-members/{learner.id}/workspace", headers=bearer(token))).status_code == 404
    assert (await client.get("/api/v1/admin/staff-members/nope/workspace", headers=bearer(token))).status_code == 404
