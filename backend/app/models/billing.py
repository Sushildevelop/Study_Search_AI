"""Billing persistence: Razorpay subscriptions, the payments made against them, per-user billing state and
the webhook event log that makes webhook processing idempotent.

Money is always stored in the smallest currency unit (paise) as an integer.
"""

from datetime import datetime, timedelta
from enum import Enum

from beanie import Document, Insert, Replace, Save, SaveChanges, before_event
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.core.clock import utc_now
from app.core.config import settings


class PlanCode(str, Enum):
    FREE = "free"
    PRO = "pro"


class BillingProvider(str, Enum):
    RAZORPAY = "razorpay"


class SubscriptionStatus(str, Enum):
    """Mirrors the Razorpay subscription lifecycle.

    created → authenticated (mandate authorised; trial running when the start is in the future) → active
    → pending (renewal charge failing, Razorpay retries) → halted (retries exhausted). ``cancelled``,
    ``completed`` and ``expired`` (never authorised before ``expire_by``) are final.
    """

    CREATED = "created"
    AUTHENTICATED = "authenticated"
    ACTIVE = "active"
    PENDING = "pending"
    HALTED = "halted"
    PAUSED = "paused"
    CANCELLED = "cancelled"
    COMPLETED = "completed"
    EXPIRED = "expired"


# A user holds at most one subscription in these states; a new checkout needs the previous one closed first.
OPEN_SUBSCRIPTION_STATUSES = frozenset({
    SubscriptionStatus.CREATED,
    SubscriptionStatus.AUTHENTICATED,
    SubscriptionStatus.ACTIVE,
    SubscriptionStatus.PENDING,
    SubscriptionStatus.PAUSED,
})
FINAL_SUBSCRIPTION_STATUSES = frozenset({
    SubscriptionStatus.CANCELLED,
    SubscriptionStatus.COMPLETED,
    SubscriptionStatus.EXPIRED,
})


class PaymentStatus(str, Enum):
    CREATED = "created"
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    REFUNDED = "refunded"
    FAILED = "failed"


class PaymentPurpose(str, Enum):
    # Mandate authorisation for a trial; Razorpay refunds it automatically.
    AUTHORIZATION = "authorization"
    # A billing-cycle charge.
    CHARGE = "charge"


class WebhookEventStatus(str, Enum):
    PROCESSING = "processing"
    PROCESSED = "processed"
    IGNORED = "ignored"
    FAILED = "failed"


class BillingAccount(Document):
    """Per-user billing state that outlives individual subscriptions (trial eligibility, provider customer)."""

    user_id: str
    provider_customer_id: str | None = None
    trial_consumed_at: datetime | None = None
    trial_subscription_id: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "billing_accounts"
        indexes = [IndexModel([("user_id", ASCENDING)], unique=True)]


class Subscription(Document):
    user_id: str
    plan_code: PlanCode
    provider: BillingProvider = BillingProvider.RAZORPAY
    provider_subscription_id: str
    provider_plan_id: str
    provider_customer_id: str | None = None
    status: SubscriptionStatus = SubscriptionStatus.CREATED
    amount_paise: int
    currency: str

    is_trial: bool = False
    trial_started_at: datetime | None = None
    trial_end: datetime | None = None
    # A paid subscription bought while earlier access is still running starts when that access ends.
    starts_at: datetime | None = None

    current_period_start: datetime | None = None
    current_period_end: datetime | None = None
    # End of the last period the customer has paid for (or the trial end): what a cancelled subscription keeps.
    paid_through: datetime | None = None
    # Premium access is granted while ``access_until`` is in the future; recomputed on every state change.
    access_until: datetime | None = None
    paid_count: int = 0

    cancel_at_period_end: bool = False
    cancel_requested_at: datetime | None = None
    cancelled_at: datetime | None = None
    ended_at: datetime | None = None

    checkout_url: str | None = None
    checkout_expires_at: datetime | None = None
    # Razorpay timestamp of the newest webhook applied; older deliveries never overwrite newer state.
    last_event_at: datetime | None = None
    last_synced_at: datetime | None = None

    # Equals ``user_id`` while the subscription is open, so the unique index allows one open subscription per
    # user without a partial index.
    open_slot: str = ""
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "subscriptions"
        use_revision = True
        indexes = [
            IndexModel([("provider_subscription_id", ASCENDING)], unique=True),
            IndexModel([("open_slot", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("access_until", DESCENDING)]),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("status", ASCENDING), ("access_until", ASCENDING)]),
        ]

    @property
    def is_open(self) -> bool:
        return self.status in OPEN_SUBSCRIPTION_STATUSES

    @property
    def defers_first_charge(self) -> bool:
        """Trials and scheduled starts only authorise a mandate at checkout; the first charge comes later."""
        return self.is_trial or self.starts_at is not None

    @before_event(Insert, Replace, Save, SaveChanges)
    def _sync_open_slot(self) -> None:
        self.open_slot = self.user_id if self.is_open else f"closed:{self.provider_subscription_id}"

    def touch(self) -> None:
        self.updated_at = utc_now()


class Payment(Document):
    user_id: str
    subscription_id: str | None = None
    provider: BillingProvider = BillingProvider.RAZORPAY
    provider_payment_id: str
    provider_subscription_id: str | None = None
    provider_invoice_id: str | None = None
    provider_order_id: str | None = None
    purpose: PaymentPurpose = PaymentPurpose.CHARGE
    status: PaymentStatus
    amount_paise: int
    amount_refunded_paise: int = 0
    refund_status: str | None = None
    currency: str
    method: str | None = None
    error_code: str | None = None
    error_description: str | None = None
    error_reason: str | None = None
    provider_created_at: datetime | None = None
    captured_at: datetime | None = None
    failed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "payments"
        use_revision = True
        indexes = [
            IndexModel([("provider_payment_id", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
            "subscription_id",
        ]

    def touch(self) -> None:
        self.updated_at = utc_now()


def _webhook_expiry() -> datetime:
    return utc_now() + timedelta(days=settings.billing_webhook_retention_days)


class WebhookEvent(Document):
    """Every verified webhook delivery, keyed by Razorpay's event id so retries are processed once."""

    provider: BillingProvider = BillingProvider.RAZORPAY
    event_id: str
    event_type: str
    payload: dict
    status: WebhookEventStatus = WebhookEventStatus.PROCESSING
    attempts: int = 1
    result: str | None = None
    last_error: str | None = None
    provider_created_at: datetime | None = None
    received_at: datetime = Field(default_factory=utc_now)
    last_attempt_at: datetime = Field(default_factory=utc_now)
    processed_at: datetime | None = None
    expires_at: datetime = Field(default_factory=_webhook_expiry)

    class Settings:
        name = "billing_webhook_events"
        indexes = [
            IndexModel([("event_id", ASCENDING)], unique=True),
            IndexModel([("status", ASCENDING), ("received_at", DESCENDING)]),
            "event_type",
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
        ]
