from datetime import datetime, timedelta, timezone

import pytest
from beanie import init_beanie
from mongomock_motor import AsyncMongoMockClient

from app.core.config import settings
from app.core.database import DOCUMENT_MODELS
from app.models.billing import PlanCode, Subscription, SubscriptionStatus
from app.services.billing.lifecycle import apply_provider_state, compute_access_until
from app.services.billing.razorpay import verify_subscription_signature, verify_webhook_signature

pytestmark = pytest.mark.billing

NOW = datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc)
GRACE = timedelta(hours=settings.billing_grace_hours)


@pytest.fixture(autouse=True)
async def beanie_models():
    await init_beanie(database=AsyncMongoMockClient()["billing_unit"], document_models=DOCUMENT_MODELS)


def _ts(value: datetime) -> int:
    return int(value.timestamp())


def _subscription(**overrides) -> Subscription:
    data = dict(
        user_id="user-1",
        plan_code=PlanCode.PRO,
        provider_subscription_id="sub_test000001",
        provider_plan_id="plan_test",
        amount_paise=10000,
        currency="INR",
    )
    data.update(overrides)
    return Subscription(**data)


def _entity(status: str, **fields) -> dict:
    return {"id": "sub_test000001", "status": status, **fields}


def test_trial_authentication_grants_access_until_trial_end():
    trial_end = NOW + timedelta(days=7)
    subscription = _subscription(is_trial=True, trial_end=trial_end)
    transition = apply_provider_state(subscription, _entity("authenticated", start_at=_ts(trial_end)), event_at=None, now=NOW)
    assert transition.entered(SubscriptionStatus.AUTHENTICATED)
    assert subscription.trial_started_at == NOW
    assert subscription.paid_through == trial_end
    assert subscription.access_until == trial_end + GRACE


def test_first_charge_after_trial_extends_paid_period():
    trial_end = NOW + timedelta(days=7)
    period_end = trial_end + timedelta(days=30)
    subscription = _subscription(is_trial=True, trial_end=trial_end)
    apply_provider_state(subscription, _entity("authenticated", start_at=_ts(trial_end)), event_at=NOW, now=NOW)
    apply_provider_state(
        subscription,
        _entity("active", paid_count=1, current_start=_ts(trial_end), current_end=_ts(period_end)),
        event_at=trial_end,
        now=trial_end,
    )
    assert subscription.status == SubscriptionStatus.ACTIVE
    assert subscription.paid_through == period_end
    assert subscription.access_until == period_end + GRACE


def test_late_authenticated_event_never_downgrades_active():
    subscription = _subscription(status=SubscriptionStatus.ACTIVE, paid_count=1, last_event_at=NOW)
    assert apply_provider_state(subscription, _entity("authenticated"), event_at=NOW - timedelta(minutes=1), now=NOW) is None
    assert subscription.status == SubscriptionStatus.ACTIVE


def test_older_running_event_is_skipped_but_api_state_applies():
    subscription = _subscription(status=SubscriptionStatus.ACTIVE, paid_count=1, last_event_at=NOW)
    stale = _entity("pending", paid_count=1)
    assert apply_provider_state(subscription, stale, event_at=NOW - timedelta(seconds=5), now=NOW) is None
    assert subscription.status == SubscriptionStatus.ACTIVE
    assert apply_provider_state(subscription, stale, event_at=None, now=NOW) is not None
    assert subscription.status == SubscriptionStatus.PENDING


def test_final_state_is_never_left():
    subscription = _subscription(status=SubscriptionStatus.CANCELLED)
    assert apply_provider_state(subscription, _entity("active"), event_at=None, now=NOW) is None
    assert subscription.status == SubscriptionStatus.CANCELLED


def test_unpaid_renewal_does_not_extend_access():
    paid_end = NOW
    next_end = NOW + timedelta(days=30)
    subscription = _subscription(status=SubscriptionStatus.ACTIVE, paid_count=1, paid_through=paid_end)
    apply_provider_state(
        subscription,
        _entity("pending", paid_count=1, current_start=_ts(paid_end), current_end=_ts(next_end)),
        event_at=None,
        now=NOW,
    )
    assert subscription.paid_through == paid_end
    assert subscription.access_until == paid_end + GRACE


def test_missed_charge_seen_with_pending_only_covers_previous_cycle():
    cycle_start = NOW
    subscription = _subscription(status=SubscriptionStatus.ACTIVE, paid_count=1, paid_through=NOW - timedelta(days=30))
    apply_provider_state(
        subscription,
        _entity("pending", paid_count=2, current_start=_ts(cycle_start), current_end=_ts(NOW + timedelta(days=30))),
        event_at=None,
        now=NOW,
    )
    assert subscription.paid_through == cycle_start


def test_halted_removes_access():
    subscription = _subscription(status=SubscriptionStatus.PENDING, paid_count=1, paid_through=NOW)
    apply_provider_state(subscription, _entity("halted", paid_count=1), event_at=None, now=NOW)
    assert subscription.access_until is None


def test_cancelled_keeps_paid_period_without_grace():
    paid_end = NOW + timedelta(days=12)
    subscription = _subscription(status=SubscriptionStatus.ACTIVE, paid_count=3, paid_through=paid_end)
    apply_provider_state(subscription, _entity("cancelled", paid_count=3), event_at=None, now=NOW)
    assert subscription.access_until == paid_end
    assert subscription.cancelled_at == NOW


def test_abandoned_checkout_grants_nothing():
    subscription = _subscription(is_trial=True, trial_end=NOW + timedelta(days=7))
    apply_provider_state(subscription, _entity("cancelled"), event_at=None, now=NOW)
    assert subscription.trial_started_at is None
    assert compute_access_until(subscription, now=NOW) is None


def test_unknown_status_is_ignored():
    subscription = _subscription()
    assert apply_provider_state(subscription, _entity("mystery"), event_at=None, now=NOW) is None


def test_webhook_signature():
    import hashlib
    import hmac

    body = b'{"event":"subscription.charged"}'
    signature = hmac.new(b"whsec", body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, signature, "whsec")
    assert not verify_webhook_signature(body + b" ", signature, "whsec")
    assert not verify_webhook_signature(body, None, "whsec")
    assert not verify_webhook_signature(body, signature, "")


def test_checkout_signature():
    import hashlib
    import hmac

    signature = hmac.new(b"secret", b"pay_1|sub_1", hashlib.sha256).hexdigest()
    assert verify_subscription_signature("pay_1", "sub_1", signature, "secret")
    assert not verify_subscription_signature("pay_2", "sub_1", signature, "secret")
