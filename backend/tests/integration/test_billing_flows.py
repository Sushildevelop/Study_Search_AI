import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone

import pytest

from app.core.config import settings
from app.models.auth import User
from app.models.billing import BillingAccount, Payment, Subscription, SubscriptionStatus, WebhookEvent
from app.services.billing.entitlements import get_daily_ai_question_limit
from app.services.billing.razorpay import RazorpayError, set_razorpay_client
from tests.integration.conftest import admin_token, bearer, register_and_verify

pytestmark = [pytest.mark.integration, pytest.mark.billing]

KEY_SECRET = "test_key_secret"
WEBHOOK_SECRET = "test_webhook_secret"
DAY = 86400


class FakeRazorpay:
    """In-memory stand-in for the Razorpay API that behaves like it for the calls billing makes."""

    def __init__(self) -> None:
        self.subscriptions: dict[str, dict] = {}
        self.payments: dict[str, dict] = {}
        self.invoices: dict[str, dict] = {}
        self.cancel_calls: list[tuple[str, bool]] = []
        self.created: list[dict] = []
        self.fail_invoice_fetch = False

    async def create_subscription(self, *, plan_id, total_count, expire_by, start_at=None, notes=None):
        subscription_id = f"sub_test{len(self.subscriptions) + 1:06d}"
        entity = {
            "id": subscription_id, "entity": "subscription", "plan_id": plan_id, "status": "created",
            "paid_count": 0, "total_count": total_count, "expire_by": int(expire_by.timestamp()),
            "start_at": int(start_at.timestamp()) if start_at else None,
            "short_url": f"https://rzp.io/i/{subscription_id}", "notes": notes or {},
            "current_start": None, "current_end": None, "customer_id": None,
        }
        self.subscriptions[subscription_id] = entity
        self.created.append({"start_at": start_at, "notes": notes})
        return dict(entity)

    async def fetch_subscription(self, subscription_id):
        return dict(self.subscriptions[subscription_id])

    async def cancel_subscription(self, subscription_id, *, at_cycle_end):
        self.cancel_calls.append((subscription_id, at_cycle_end))
        entity = self.subscriptions[subscription_id]
        if entity["status"] in ("cancelled", "completed", "expired"):
            raise RazorpayError("Subscription is not cancellable in its current status", status_code=400)
        if not at_cycle_end:
            entity.update(status="cancelled", ended_at=int(time.time()))
        return dict(entity)

    async def fetch_payment(self, payment_id):
        return dict(self.payments[payment_id])

    async def fetch_invoice(self, invoice_id):
        if self.fail_invoice_fetch:
            raise RazorpayError("Could not reach Razorpay.")
        return dict(self.invoices[invoice_id])

    async def close(self):
        pass

    # Helpers that simulate what happens on Razorpay's side.

    def authenticate(self, subscription_id: str, payment_id: str, amount: int = 500) -> str:
        entity = self.subscriptions[subscription_id]
        entity.update(status="authenticated", customer_id="cust_test0001")
        if entity["start_at"] is None:
            # Immediate start: the authorisation payment is the first charge.
            now = int(time.time())
            entity.update(status="active", paid_count=1, current_start=now, current_end=now + 30 * DAY)
            amount = 10000
        self.payments[payment_id] = {"id": payment_id, "entity": "payment", "amount": amount, "currency": "INR",
                                     "status": "captured", "method": "card", "created_at": int(time.time())}
        return hmac.new(KEY_SECRET.encode(), f"{payment_id}|{subscription_id}".encode(), hashlib.sha256).hexdigest()

    def charge(self, subscription_id: str, start: int, payment_id: str, invoice_id: str) -> dict:
        entity = self.subscriptions[subscription_id]
        entity.update(status="active", paid_count=entity["paid_count"] + 1, current_start=start,
                      current_end=start + 30 * DAY)
        payment = {"id": payment_id, "entity": "payment", "amount": 10000, "currency": "INR", "status": "captured",
                   "method": "upi", "invoice_id": invoice_id, "created_at": start}
        self.payments[payment_id] = payment
        self.invoices[invoice_id] = {"id": invoice_id, "subscription_id": subscription_id}
        return payment


@pytest.fixture
def razorpay(monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_test_key")
    monkeypatch.setattr(settings, "razorpay_key_secret", KEY_SECRET)
    monkeypatch.setattr(settings, "razorpay_webhook_secret", WEBHOOK_SECRET)
    monkeypatch.setattr(settings, "razorpay_pro_plan_id", "plan_test_pro")

    async def no_rate_limit(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.routes.billing.enforce_rate_limit", no_rate_limit)
    fake = FakeRazorpay()
    set_razorpay_client(fake)
    yield fake
    set_razorpay_client(None)


class Webhooks:
    def __init__(self, client) -> None:
        self.client = client
        self.counter = 0

    async def send(self, event: str, *, subscription: dict | None = None, payment: dict | None = None,
                   refund: dict | None = None, created_at: int | None = None, event_id: str | None = None,
                   signature: str | None = None):
        self.counter += 1
        payload = {"entity": "event", "event": event, "payload": {},
                   "created_at": created_at or int(time.time()) + self.counter}
        for name, entity in (("subscription", subscription), ("payment", payment), ("refund", refund)):
            if entity is not None:
                payload["payload"][name] = {"entity": dict(entity)}
        body = json.dumps(payload).encode()
        headers = {
            "Content-Type": "application/json",
            "X-Razorpay-Signature": signature or hmac.new(WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest(),
            "X-Razorpay-Event-Id": event_id or f"evt_test{self.counter:06d}",
        }
        return await self.client.post("/api/v1/billing/webhooks/razorpay", content=body, headers=headers)


@pytest.fixture
def webhooks(client):
    return Webhooks(client)


async def _customer(client, mailbox, email="learner@example.com") -> dict:
    token = (await register_and_verify(client, mailbox, email))["access_token"]
    return bearer(token)


async def _checkout(client, headers) -> dict:
    response = await client.post("/api/v1/billing/checkout", json={"plan_code": "pro"}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def _verify(client, headers, subscription_id, payment_id, signature):
    return await client.post("/api/v1/billing/checkout/verify", headers=headers, json={
        "razorpay_payment_id": payment_id, "razorpay_subscription_id": subscription_id,
        "razorpay_signature": signature,
    })


async def _billing(client, headers) -> dict:
    response = await client.get("/api/v1/billing/me", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


async def test_plans_are_public(client, razorpay):
    response = await client.get("/api/v1/billing/plans")
    assert response.status_code == 200
    body = response.json()
    assert body["billing_enabled"] is True
    assert [plan["code"] for plan in body["items"]] == ["free", "pro"]
    pro = body["items"][1]
    assert pro["amount_paise"] == 10000 and pro["currency"] == "INR" and pro["trial_days"] == 7


async def test_new_customer_starts_on_free(client, mailbox, razorpay):
    headers = await _customer(client, mailbox)
    billing = await _billing(client, headers)
    assert billing["plan"]["code"] == "free"
    assert billing["trial_eligible"] is True and billing["can_checkout"] is True
    assert billing["subscription"] is None


async def test_trial_checkout_verify_charge_and_cancel(client, mailbox, razorpay, webhooks):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    assert checkout["is_trial"] is True
    assert checkout["key_id"] == "rzp_test_key"
    assert checkout["prefill"]["email"] == "learner@example.com"
    trial_end = datetime.fromisoformat(checkout["trial_end"])
    assert timedelta(days=6, hours=23) < trial_end - datetime.now(timezone.utc) <= timedelta(days=7)

    # Closing the payment window and retrying hands back the same checkout.
    again = await _checkout(client, headers)
    assert again["subscription_id"] == checkout["subscription_id"]
    assert len(razorpay.subscriptions) == 1

    subscription_id = checkout["subscription_id"]
    signature = razorpay.authenticate(subscription_id, "pay_auth00001")
    bad = await _verify(client, headers, subscription_id, "pay_auth00001", "0" * 64)
    assert bad.status_code == 400 and bad.json()["code"] == "invalid_payment_signature"

    response = await _verify(client, headers, subscription_id, "pay_auth00001", signature)
    assert response.status_code == 200, response.text
    billing = response.json()
    assert billing["plan"]["code"] == "pro" and billing["is_trial"] is True
    assert billing["subscription"]["status"] == "authenticated"
    assert billing["trial_eligible"] is False and billing["can_cancel"] is True
    user = await User.find_one(User.email == "learner@example.com")
    assert await get_daily_ai_question_limit(user) == settings.pro_daily_ai_question_limit
    account = await BillingAccount.find_one(BillingAccount.user_id == str(user.id))
    assert account.trial_consumed_at is not None
    auth_payment = await Payment.find_one(Payment.provider_payment_id == "pay_auth00001")
    assert auth_payment.purpose == "authorization"
    subjects = [message.subject for message in await mailbox.messages("learner@example.com")]
    assert any("trial has started" in subject for subject in subjects)
    assert not any("Payment received" in subject for subject in subjects)

    # The webhook for the same authentication arrives later and changes nothing.
    response = await webhooks.send("subscription.authenticated", subscription=razorpay.subscriptions[subscription_id])
    assert response.status_code == 200
    assert len([s for s in [m.subject for m in await mailbox.messages()] if "trial has started" in s]) == 1

    # Trial ends: the first cycle is charged.
    start = int(trial_end.timestamp())
    payment = razorpay.charge(subscription_id, start, "pay_charge0001", "inv_test0001")
    response = await webhooks.send("subscription.charged", subscription=razorpay.subscriptions[subscription_id],
                                   payment=payment)
    assert response.status_code == 200 and response.json()["status"] == "processed"
    billing = await _billing(client, headers)
    assert billing["subscription"]["status"] == "active" and billing["is_trial"] is False
    assert datetime.fromisoformat(billing["subscription"]["paid_through"]) == datetime.fromtimestamp(start + 30 * DAY, timezone.utc)
    assert any("Payment received" in m.subject for m in await mailbox.messages("learner@example.com"))

    payments = (await client.get("/api/v1/billing/payments", headers=headers)).json()
    assert payments["total"] == 2
    assert {item["provider_payment_id"] for item in payments["items"]} == {"pay_auth00001", "pay_charge0001"}

    # A paid period is honoured: cancel at cycle end, access stays.
    response = await client.post("/api/v1/billing/subscription/cancel", headers=headers)
    assert response.status_code == 200, response.text
    billing = response.json()
    assert razorpay.cancel_calls[-1] == (subscription_id, True)
    assert billing["subscription"]["cancel_at_period_end"] is True
    assert billing["plan"]["code"] == "pro" and billing["can_cancel"] is False
    again = await client.post("/api/v1/billing/subscription/cancel", headers=headers)
    assert again.status_code == 200 and len(razorpay.cancel_calls) == 1

    # Razorpay cancels at cycle end; access runs until the paid period ends, without grace.
    razorpay.subscriptions[subscription_id].update(status="cancelled", ended_at=start + 30 * DAY)
    await webhooks.send("subscription.cancelled", subscription=razorpay.subscriptions[subscription_id])
    billing = await _billing(client, headers)
    assert billing["subscription"]["status"] == "cancelled"
    assert billing["access_until"] == billing["subscription"]["paid_through"]
    assert billing["can_checkout"] is True and billing["trial_eligible"] is False

    # Subscribing again while paid access runs starts the new subscription when it ends, with no new trial.
    checkout = await _checkout(client, headers)
    assert checkout["is_trial"] is False
    assert checkout["starts_at"] == billing["subscription"]["paid_through"]


async def test_cancel_during_trial_is_immediate_and_keeps_trial(client, mailbox, razorpay):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    subscription_id = checkout["subscription_id"]
    signature = razorpay.authenticate(subscription_id, "pay_auth00002")
    assert (await _verify(client, headers, subscription_id, "pay_auth00002", signature)).status_code == 200

    billing = (await client.post("/api/v1/billing/subscription/cancel", headers=headers)).json()
    assert razorpay.cancel_calls[-1] == (subscription_id, False)
    assert billing["subscription"]["status"] == "cancelled"
    assert billing["plan"]["code"] == "pro" and billing["access_until"] == checkout["trial_end"]
    assert any("cancelled" in m.subject for m in await mailbox.messages("learner@example.com"))

    # The trial is used up: the next checkout charges right after the trial access ends.
    checkout = await _checkout(client, headers)
    assert checkout["is_trial"] is False and checkout["starts_at"] == billing["access_until"]


async def test_immediate_subscription_without_trial(client, mailbox, razorpay, monkeypatch):
    monkeypatch.setattr(settings, "billing_trial_days", 0)
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    assert checkout["is_trial"] is False and checkout["starts_at"] is None
    signature = razorpay.authenticate(checkout["subscription_id"], "pay_first0001")
    billing = (await _verify(client, headers, checkout["subscription_id"], "pay_first0001", signature)).json()
    assert billing["subscription"]["status"] == "active" and billing["plan"]["code"] == "pro"
    payment = await Payment.find_one(Payment.provider_payment_id == "pay_first0001")
    assert payment.purpose == "charge" and payment.status == "captured"
    assert any("Payment received" in m.subject for m in await mailbox.messages("learner@example.com"))


async def test_renewal_failure_grace_then_halt(client, mailbox, razorpay, webhooks):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    subscription_id = checkout["subscription_id"]
    signature = razorpay.authenticate(subscription_id, "pay_auth00003")
    await _verify(client, headers, subscription_id, "pay_auth00003", signature)
    start = int(datetime.fromisoformat(checkout["trial_end"]).timestamp())
    payment = razorpay.charge(subscription_id, start, "pay_charge0003", "inv_test0003")
    await webhooks.send("subscription.charged", subscription=razorpay.subscriptions[subscription_id], payment=payment)

    # Renewal fails: the new cycle starts unpaid and Razorpay retries.
    entity = razorpay.subscriptions[subscription_id]
    entity.update(status="pending", current_start=start + 30 * DAY, current_end=start + 60 * DAY)
    await webhooks.send("subscription.pending", subscription=entity)
    billing = await _billing(client, headers)
    assert billing["subscription"]["status"] == "pending" and billing["plan"]["code"] == "pro"
    expected = datetime.fromtimestamp(start + 30 * DAY, timezone.utc) + timedelta(hours=settings.billing_grace_hours)
    assert datetime.fromisoformat(billing["access_until"]) == expected
    assert any("payment failed" in m.subject for m in await mailbox.messages("learner@example.com"))

    entity.update(status="halted")
    await webhooks.send("subscription.halted", subscription=entity)
    billing = await _billing(client, headers)
    assert billing["plan"]["code"] == "free" and billing["subscription"]["status"] == "halted"
    assert billing["can_checkout"] is True

    # A new checkout cancels the halted subscription so it can never charge again.
    await _checkout(client, headers)
    assert (subscription_id, False) in razorpay.cancel_calls
    assert (await Subscription.find_one(Subscription.provider_subscription_id == subscription_id)).status == "cancelled"


async def test_webhook_security_and_idempotency(client, mailbox, razorpay, webhooks):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    entity = razorpay.subscriptions[checkout["subscription_id"]]
    razorpay.authenticate(checkout["subscription_id"], "pay_auth00004")

    forged = await webhooks.send("subscription.authenticated", subscription=entity, signature="f" * 64)
    assert forged.status_code == 400 and forged.json()["code"] == "invalid_webhook_signature"
    assert await WebhookEvent.count() == 0

    first = await webhooks.send("subscription.authenticated", subscription=entity, event_id="evt_same")
    duplicate = await webhooks.send("subscription.authenticated", subscription=entity, event_id="evt_same")
    assert first.json()["status"] == "processed" and duplicate.json()["status"] == "duplicate"
    event = await WebhookEvent.find_one(WebhookEvent.event_id == "evt_same")
    assert event.status == "processed" and event.attempts == 1

    unknown = await webhooks.send("order.paid", subscription=entity)
    assert unknown.json()["status"] == "ignored"
    stranger = await webhooks.send("subscription.activated", subscription={**entity, "id": "sub_elsewhere1"})
    assert stranger.json()["status"] == "ignored"


async def test_failed_webhook_is_retried(client, mailbox, razorpay, webhooks):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    subscription_id = checkout["subscription_id"]
    signature = razorpay.authenticate(subscription_id, "pay_auth00005")
    await _verify(client, headers, subscription_id, "pay_auth00005", signature)
    payment = razorpay.charge(subscription_id, int(time.time()), "pay_charge0005", "inv_test0005")

    razorpay.fail_invoice_fetch = True
    failed = await webhooks.send("payment.captured", payment=payment, event_id="evt_retry")
    assert failed.status_code == 500
    assert (await WebhookEvent.find_one(WebhookEvent.event_id == "evt_retry")).status == "failed"

    razorpay.fail_invoice_fetch = False
    retried = await webhooks.send("payment.captured", payment=payment, event_id="evt_retry")
    assert retried.status_code == 200 and retried.json()["status"] == "processed"
    event = await WebhookEvent.find_one(WebhookEvent.event_id == "evt_retry")
    assert event.status == "processed" and event.attempts == 2
    recorded = await Payment.find_one(Payment.provider_payment_id == "pay_charge0005")
    assert recorded.subscription_id is not None and recorded.status == "captured"

    refund = {"id": "rfnd_test0001", "payment_id": "pay_charge0005", "amount": 10000}
    await webhooks.send("refund.processed", refund=refund,
                        payment={**payment, "status": "refunded", "amount_refunded": 10000, "refund_status": "full"})
    recorded = await Payment.find_one(Payment.provider_payment_id == "pay_charge0005")
    assert recorded.status == "refunded" and recorded.amount_refunded_paise == 10000


async def test_one_open_subscription_per_customer(client, mailbox, razorpay):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    signature = razorpay.authenticate(checkout["subscription_id"], "pay_auth00006")
    await _verify(client, headers, checkout["subscription_id"], "pay_auth00006", signature)
    response = await client.post("/api/v1/billing/checkout", json={"plan_code": "pro"}, headers=headers)
    assert response.status_code == 409 and response.json()["code"] == "subscription_exists"
    response = await client.post("/api/v1/billing/checkout", json={"plan_code": "free"}, headers=headers)
    assert response.status_code == 400 and response.json()["code"] == "plan_not_purchasable"


async def test_expired_checkout_is_replaced(client, mailbox, razorpay):
    headers = await _customer(client, mailbox)
    first = await _checkout(client, headers)
    subscription = await Subscription.find_one(Subscription.provider_subscription_id == first["subscription_id"])
    subscription.checkout_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    await subscription.save()
    second = await _checkout(client, headers)
    assert second["subscription_id"] != first["subscription_id"]
    assert second["is_trial"] is True
    old = await Subscription.find_one(Subscription.provider_subscription_id == first["subscription_id"])
    assert old.status in (SubscriptionStatus.CANCELLED, SubscriptionStatus.EXPIRED)
    assert not any("cancelled" in m.subject for m in await mailbox.messages("learner@example.com"))


async def test_billing_guards(client, mailbox, razorpay, monkeypatch):
    admin_headers = bearer(await admin_token(client))
    response = await client.post("/api/v1/billing/checkout", json={"plan_code": "pro"}, headers=admin_headers)
    assert response.status_code == 403 and response.json()["code"] == "billing_customers_only"
    assert (await client.post("/api/v1/billing/checkout", json={"plan_code": "pro"})).status_code == 401

    customer = await _customer(client, mailbox)
    response = await client.get("/api/v1/admin/billing/subscriptions", headers=customer)
    assert response.status_code == 403

    monkeypatch.setattr(settings, "razorpay_pro_plan_id", "")
    response = await client.post("/api/v1/billing/checkout", json={"plan_code": "pro"}, headers=customer)
    assert response.status_code == 503 and response.json()["code"] == "billing_unavailable"


async def test_admin_billing_endpoints(client, mailbox, razorpay, webhooks):
    headers = await _customer(client, mailbox)
    checkout = await _checkout(client, headers)
    razorpay.authenticate(checkout["subscription_id"], "pay_auth00007")
    admin_headers = bearer(await admin_token(client))

    listed = (await client.get("/api/v1/admin/billing/subscriptions?status=created", headers=admin_headers)).json()
    assert listed["total"] == 1 and listed["items"][0]["status"] == "created"

    synced = await client.post(f"/api/v1/admin/billing/subscriptions/{checkout['subscription_id']}/sync",
                               headers=admin_headers)
    assert synced.status_code == 200 and synced.json()["status"] == "authenticated"

    await webhooks.send("order.paid", subscription=razorpay.subscriptions[checkout["subscription_id"]],
                        event_id="evt_admin")
    events = (await client.get("/api/v1/admin/billing/webhook-events", headers=admin_headers)).json()
    assert events["items"][0]["event_id"] == "evt_admin"
    replayed = await client.post("/api/v1/admin/billing/webhook-events/evt_admin/replay", headers=admin_headers)
    assert replayed.status_code == 200 and replayed.json()["attempts"] == 2

    report = (await client.post("/api/v1/admin/billing/reconcile", headers=admin_headers)).json()
    assert report["failed"] == 0
