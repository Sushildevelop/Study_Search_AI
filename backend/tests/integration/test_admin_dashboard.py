"""Admin dashboard: real counts and comparisons from seeded data, user joins, access control, and the
subscription search and audit log filters the dashboard links to."""

from datetime import timedelta

import pytest

from app.core.clock import utc_now
from app.models.auth import AuditLog, User
from app.models.billing import Payment, PaymentPurpose, PaymentStatus, PlanCode, Subscription, SubscriptionStatus, WebhookEvent, WebhookEventStatus
from app.models.chat import ChatMessage, ChatMessageRole
from app.models.ncert import IngestionJob, IngestionStatus
from app.models.usage import AIUsage, AIUsageStatus
from app.schemas.admin import ServiceHealth
from app.services import admin_dashboard
from tests.integration.conftest import admin_token, bearer, register_and_verify


@pytest.fixture(autouse=True)
def healthy_services(monkeypatch):
    async def fake_health():
        return [ServiceHealth(name=name, status="ok", latency_ms=1) for name in ("mongodb", "redis", "qdrant")]

    monkeypatch.setattr(admin_dashboard, "service_health", fake_health)


async def _seed(learner_id: str, other_id: str) -> None:
    now = utc_now()
    old = now - timedelta(days=40)
    subscription = Subscription(user_id=learner_id, plan_code=PlanCode.PRO, provider_subscription_id="sub_paying01",
                                provider_plan_id="plan_x", status=SubscriptionStatus.ACTIVE, amount_paise=10000,
                                currency="INR", paid_count=1, current_period_end=now + timedelta(days=20),
                                created_at=now - timedelta(minutes=5))
    await subscription.insert()
    await Subscription(user_id=other_id, plan_code=PlanCode.PRO, provider_subscription_id="sub_trial001",
                       provider_plan_id="plan_x", status=SubscriptionStatus.AUTHENTICATED, amount_paise=10000,
                       currency="INR", is_trial=True).insert()
    await Payment(user_id=learner_id, subscription_id=str(subscription.id), provider_payment_id="pay_now001",
                  purpose=PaymentPurpose.CHARGE, status=PaymentStatus.CAPTURED, amount_paise=10000, currency="INR",
                  captured_at=now - timedelta(hours=1)).insert()
    await Payment(user_id=learner_id, provider_payment_id="pay_ref001", purpose=PaymentPurpose.CHARGE,
                  status=PaymentStatus.REFUNDED, amount_paise=10000, amount_refunded_paise=4000, currency="INR",
                  captured_at=now - timedelta(days=2)).insert()
    # The previous 30-day range, for comparison.
    await Payment(user_id=learner_id, provider_payment_id="pay_old001", purpose=PaymentPurpose.CHARGE,
                  status=PaymentStatus.CAPTURED, amount_paise=10000, currency="INR", captured_at=old, created_at=old).insert()
    # Trial authorisations are refunded by Razorpay and are not revenue.
    await Payment(user_id=other_id, provider_payment_id="pay_auth001", purpose=PaymentPurpose.AUTHORIZATION,
                  status=PaymentStatus.CAPTURED, amount_paise=500, currency="INR", captured_at=now).insert()

    for index, (user_id, status) in enumerate([
        (learner_id, AIUsageStatus.COMPLETED), (learner_id, AIUsageStatus.COMPLETED),
        (learner_id, AIUsageStatus.FAILED), (other_id, AIUsageStatus.RESERVED),
    ]):
        await AIUsage(user_id=user_id, usage_date=now.date(), request_id=f"req-{index}", status=status).insert()
    await AIUsage(user_id=other_id, usage_date=old.date(), request_id="req-old", status=AIUsageStatus.COMPLETED,
                  created_at=old).insert()

    session_id = subscription.id  # any ObjectId works as a session reference here
    for sequence, grounded in enumerate([True, True, False]):
        await ChatMessage(session_id=session_id, user_id=learner_id, role=ChatMessageRole.ASSISTANT, content="answer",
                          sequence=sequence, grounded=grounded, latency_ms=1000 * (sequence + 1)).insert()
    await IngestionJob(book_id=subscription.id, status=IngestionStatus.FAILED).insert()
    await WebhookEvent(event_id="evt_failed1", event_type="payment.failed", payload={},
                       status=WebhookEventStatus.FAILED).insert()
    await AuditLog(actor_user_id=learner_id, action="billing.subscription_cancelled", target_type="subscription").insert()


async def _learners(client, mailbox) -> tuple[str, str]:
    await register_and_verify(client, mailbox, "asha@example.com")
    await register_and_verify(client, mailbox, "ravi@example.com")
    asha = await User.find_one(User.email == "asha@example.com")
    ravi = await User.find_one(User.email == "ravi@example.com")
    return str(asha.id), str(ravi.id)


async def test_dashboard_reports_real_counts_and_comparisons(client, mailbox):
    learner_id, other_id = await _learners(client, mailbox)
    await _seed(learner_id, other_id)
    token = await admin_token(client)

    response = await client.get("/api/v1/admin/dashboard", params={"range": "30d"}, headers=bearer(token))
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["range"] == "30d" and len(data["series"]) == 30
    assert data["users"]["customers"] == 2 and data["users"]["admins"] == 1
    assert data["users"]["new"]["current"] == 3

    revenue = data["revenue"]
    assert revenue["mrr_paise"] == 10000 and revenue["paying"] == 1 and revenue["trialing"] == 1
    # 100.00 captured + (100.00 - 40.00 refunded); the authorisation is excluded.
    assert revenue["revenue"] == {"current": 16000, "previous": 10000}
    assert revenue["refunds_paise"] == 4000
    assert revenue["conversion_rate"] == 0.5 and revenue["arpu_paise"] == 10000
    assert {item["status"]: item["count"] for item in data["subscription_statuses"]} == {"authenticated": 1, "active": 1}
    assert revenue["new_subscriptions"] == {"current": 2, "previous": 0}

    engagement = data["engagement"]
    # Failed questions were refunded and do not count.
    assert engagement["questions"] == {"current": 3, "previous": 1}
    assert engagement["learners"]["current"] == 2
    assert engagement["answers"] == 3 and engagement["grounded_rate"] == pytest.approx(0.6667)
    assert engagement["avg_latency_ms"] == 2000

    assert sum(point["questions"] for point in data["series"]) == 3
    assert sum(point["revenue_paise"] for point in data["series"]) == 16000
    assert data["series"][-1]["date"] == utc_now().date().isoformat()

    assert data["top_learners"][0] == {"user_id": learner_id, "name": "Test Learner", "email": "asha@example.com", "questions": 2}
    assert [row["email"] for row in data["recent_subscriptions"]] == ["ravi@example.com", "asha@example.com"]
    assert all(row["purpose"] == "charge" for row in data["recent_payments"])
    assert data["knowledge"]["jobs"]["failed"] == 1
    attention = {item["key"]: item["count"] for item in data["attention"]}
    assert attention["failed_webhooks"] == 1 and attention["failed_ingestion"] == 1
    cancelled = next(item for item in data["recent_activity"] if item["action"] == "billing.subscription_cancelled")
    assert cancelled["actor_email"] == "asha@example.com"


async def test_dashboard_on_an_empty_platform(client):
    token = await admin_token(client)
    response = await client.get("/api/v1/admin/dashboard", params={"range": "7d"}, headers=bearer(token))
    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data["series"]) == 7
    assert data["revenue"]["conversion_rate"] is None and data["engagement"]["grounded_rate"] is None
    assert data["attention"] == []


async def test_dashboard_is_admin_only_and_validates_range(client, mailbox):
    customer = await register_and_verify(client, mailbox, "student@example.com")
    assert (await client.get("/api/v1/admin/dashboard", headers=bearer(customer["access_token"]))).status_code == 403
    token = await admin_token(client)
    assert (await client.get("/api/v1/admin/dashboard", params={"range": "1y"}, headers=bearer(token))).status_code == 422


async def test_subscription_search_and_user_join(client, mailbox):
    learner_id, other_id = await _learners(client, mailbox)
    await _seed(learner_id, other_id)
    headers = bearer(await admin_token(client))

    response = await client.get("/api/v1/admin/billing/subscriptions", params={"q": "ASHA@"}, headers=headers)
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert [item["provider_subscription_id"] for item in items] == ["sub_paying01"]
    assert items[0]["user_email"] == "asha@example.com" and items[0]["user_name"] == "Test Learner"

    by_id = await client.get("/api/v1/admin/billing/subscriptions", params={"q": "sub_trial001"}, headers=headers)
    assert [item["user_email"] for item in by_id.json()["items"]] == ["ravi@example.com"]

    filtered = await client.get("/api/v1/admin/billing/subscriptions", params={"status": ["active", "pending"]}, headers=headers)
    assert filtered.json()["total"] == 1


async def test_audit_log_filters_and_actor_join(client, mailbox):
    learner_id, other_id = await _learners(client, mailbox)
    await _seed(learner_id, other_id)
    headers = bearer(await admin_token(client))

    response = await client.get("/api/v1/admin/audit-logs", params={"action": "billing."}, headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 1
    assert body["items"][0]["action"] == "billing.subscription_cancelled"
    assert body["items"][0]["actor_email"] == "asha@example.com"
