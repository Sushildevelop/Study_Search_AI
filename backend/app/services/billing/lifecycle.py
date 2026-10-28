"""The subscription state machine: how a Razorpay subscription entity changes a local :class:`Subscription`.

Pure functions with no I/O. Webhooks arrive out of order and can be redelivered, and API fetches race with
them, so applying state follows three rules:

1. The lifecycle only moves forward (created → authenticated → running → final); a late ``authenticated``
   never overwrites ``active``, and nothing leaves a final state.
2. Among running states (active, pending, halted, paused), a webhook older than the newest one applied is
   skipped. Entities fetched from the API are current by definition and always apply.
3. ``paid_through`` only advances when Razorpay's ``paid_count`` grows, so a renewal that has not been paid
   yet never extends access.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
from typing import Any

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.models.billing import FINAL_SUBSCRIPTION_STATUSES, Subscription, SubscriptionStatus

logger = logging.getLogger(__name__)

_LIFECYCLE_RANK = {
    SubscriptionStatus.CREATED: 0,
    SubscriptionStatus.AUTHENTICATED: 1,
    SubscriptionStatus.ACTIVE: 2,
    SubscriptionStatus.PENDING: 2,
    SubscriptionStatus.HALTED: 2,
    SubscriptionStatus.PAUSED: 2,
    SubscriptionStatus.CANCELLED: 3,
    SubscriptionStatus.COMPLETED: 3,
    SubscriptionStatus.EXPIRED: 3,
}
_TRIAL_RUNNING_STATUSES = {
    SubscriptionStatus.AUTHENTICATED,
    SubscriptionStatus.ACTIVE,
    SubscriptionStatus.PENDING,
    SubscriptionStatus.HALTED,
    SubscriptionStatus.PAUSED,
}


@dataclass(frozen=True)
class Transition:
    previous: SubscriptionStatus
    current: SubscriptionStatus

    @property
    def changed(self) -> bool:
        return self.previous != self.current

    def entered(self, status: SubscriptionStatus) -> bool:
        return self.changed and self.current == status


def from_unix(value: Any) -> datetime | None:
    if value in (None, "", 0):
        return None
    return datetime.fromtimestamp(int(value), tz=timezone.utc)


def _later(current: datetime | None, candidate: datetime | None) -> datetime | None:
    if candidate is None:
        return current
    if current is None:
        return candidate
    return max(as_utc(current), candidate)


def compute_access_until(subscription: Subscription, *, now: datetime | None = None) -> datetime | None:
    now = now or utc_now()
    grace = timedelta(hours=settings.billing_grace_hours)
    status = subscription.status
    paid_through = as_utc(subscription.paid_through) if subscription.paid_through else None
    if status in (SubscriptionStatus.AUTHENTICATED, SubscriptionStatus.ACTIVE):
        # Without a paid period yet, the first charge is in flight; the grace window bridges it.
        return (paid_through or now) + grace
    if status == SubscriptionStatus.PENDING:
        # Razorpay is retrying the renewal charge: keep access for the grace window after the paid period.
        return paid_through + grace if paid_through else None
    if status in (SubscriptionStatus.CANCELLED, SubscriptionStatus.COMPLETED):
        return paid_through
    return None


def apply_provider_state(
    subscription: Subscription,
    entity: dict[str, Any],
    *,
    event_at: datetime | None,
    now: datetime | None = None,
) -> Transition | None:
    """Apply a Razorpay subscription entity in place.

    ``event_at`` is the webhook's timestamp, or ``None`` for an entity fetched from the API just now.
    Returns ``None`` when the entity is stale or unusable and nothing was changed.
    """
    now = now or utc_now()
    try:
        new_status = SubscriptionStatus(entity["status"])
    except (KeyError, ValueError):
        logger.warning("Ignoring subscription entity with unknown status %r", entity.get("status"))
        return None

    previous = subscription.status
    if previous in FINAL_SUBSCRIPTION_STATUSES and new_status != previous:
        return None
    if _LIFECYCLE_RANK[new_status] < _LIFECYCLE_RANK[previous]:
        return None
    if event_at is not None:
        last_event_at = as_utc(subscription.last_event_at) if subscription.last_event_at else None
        same_stage = _LIFECYCLE_RANK[new_status] == _LIFECYCLE_RANK[previous]
        if same_stage and last_event_at is not None and event_at < last_event_at:
            return None
        subscription.last_event_at = _later(last_event_at, event_at)
    else:
        subscription.last_synced_at = now

    subscription.status = new_status
    subscription.provider_customer_id = entity.get("customer_id") or subscription.provider_customer_id
    period_start = from_unix(entity.get("current_start"))
    period_end = from_unix(entity.get("current_end"))
    subscription.current_period_start = period_start or subscription.current_period_start
    subscription.current_period_end = period_end or subscription.current_period_end
    subscription.ended_at = from_unix(entity.get("ended_at")) or subscription.ended_at
    subscription.checkout_url = entity.get("short_url") or subscription.checkout_url

    if subscription.is_trial:
        subscription.trial_end = from_unix(entity.get("start_at")) or subscription.trial_end
        if new_status in _TRIAL_RUNNING_STATUSES and subscription.trial_started_at is None:
            subscription.trial_started_at = now
        if subscription.trial_started_at is not None and subscription.trial_end is not None:
            subscription.paid_through = _later(subscription.paid_through, as_utc(subscription.trial_end))

    paid_count = int(entity.get("paid_count") or 0)
    if paid_count > subscription.paid_count:
        if new_status in (SubscriptionStatus.PENDING, SubscriptionStatus.HALTED):
            # The newest cycle is the unpaid one; payments cover everything before it.
            subscription.paid_through = _later(subscription.paid_through, period_start)
        else:
            subscription.paid_through = _later(subscription.paid_through, period_end)
        subscription.paid_count = paid_count

    if new_status == SubscriptionStatus.CANCELLED and subscription.cancelled_at is None:
        subscription.cancelled_at = event_at or now
    subscription.access_until = compute_access_until(subscription, now=now)
    subscription.touch()
    return Transition(previous=previous, current=new_status)
