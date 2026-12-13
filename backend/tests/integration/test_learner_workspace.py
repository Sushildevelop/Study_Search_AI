"""Admin view of one learner's workspace: same data the learner sees, admin-only, learners only, audited."""

from datetime import timedelta

import pytest

from app.core.clock import utc_now
from app.core.security import hash_password
from app.models.auth import AuditLog, RoleName, User, UserStatus
from app.models.billing import PlanCode, Subscription, SubscriptionStatus
from app.models.chat import ChatSession
from app.models.usage import AIUsage, AIUsageStatus
from tests.integration.conftest import PASSWORD, admin_token, bearer, login, register_and_verify


class FakeRedis:
    async def get(self, _key: str) -> str:
        return "4"


@pytest.fixture(autouse=True)
def quota(monkeypatch):
    async def connect():
        return FakeRedis()

    async def limit(_user):
        return 50

    monkeypatch.setattr("app.services.usage.connect_redis", connect)
    monkeypatch.setattr("app.services.usage.get_daily_ai_question_limit", limit)


async def _seed_learner(client, mailbox) -> tuple[dict, User]:
    auth = await register_and_verify(client, mailbox, "asha@example.com")
    asha = await User.find_one(User.email == "asha@example.com")
    now = utc_now()
    for index, days_ago in enumerate([0, 1, 2]):
        await AIUsage(user_id=str(asha.id), usage_date=(now - timedelta(days=days_ago)).date(), request_id=f"q-{index}",
                      status=AIUsageStatus.COMPLETED, created_at=now - timedelta(days=days_ago)).insert()
    await ChatSession(user_id=str(asha.id), title="About light", last_message_at=now).insert()
    await Subscription(user_id=str(asha.id), plan_code=PlanCode.PRO, provider_subscription_id="sub_asha01",
                       provider_plan_id="plan_x", status=SubscriptionStatus.ACTIVE, amount_paise=10000, currency="INR",
                       access_until=now + timedelta(days=10)).insert()
    return bearer(auth["access_token"]), asha


async def test_admin_sees_the_learners_own_dashboard(client, mailbox):
    learner_headers, asha = await _seed_learner(client, mailbox)
    own = (await client.get("/api/v1/usage/insights", headers=learner_headers)).json()

    token = await admin_token(client)
    response = await client.get(f"/api/v1/admin/learners/{asha.id}/workspace", headers=bearer(token))
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["learner"]["user_id"] == str(asha.id) and data["learner"]["email"] == "asha@example.com"
    assert data["learner"]["plan"] == "pro"
    assert data["usage"]["used"] == 4 and data["usage"]["limit"] == 50
    # The same numbers the learner gets for themselves.
    for key in ("streak", "questions_total", "week", "chats_total", "activity", "recent_sessions"):
        assert data["insights"][key] == own[key], key
    assert data["insights"]["streak"]["current"] == 3

    audit = await AuditLog.find_one(AuditLog.action == "admin.learner_workspace_viewed")
    assert audit is not None and audit.target_id == str(asha.id)


async def test_only_admins_and_only_learners(client, mailbox):
    learner_headers, asha = await _seed_learner(client, mailbox)
    url = f"/api/v1/admin/learners/{asha.id}/workspace"

    assert (await client.get(url, headers=learner_headers)).status_code == 403
    await User(email="staff@example.com", password_hash=hash_password(PASSWORD), full_name="Meera Staff",
               role_name=RoleName.STAFF, status=UserStatus.ACTIVE, email_verified=True).insert()
    staff = (await login(client, "staff@example.com"))["access_token"]
    assert (await client.get(url, headers=bearer(staff))).status_code == 403

    token = await admin_token(client)
    admin = await User.find_one(User.email == "admin@example.com")
    assert (await client.get(f"/api/v1/admin/learners/{admin.id}/workspace", headers=bearer(token))).status_code == 404
    assert (await client.get("/api/v1/admin/learners/not-an-id/workspace", headers=bearer(token))).status_code == 404
