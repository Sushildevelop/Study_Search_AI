from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from app.core.clock import as_utc
from app.models.auth import User
from app.models.billing import (
    Payment,
    PaymentPurpose,
    PaymentStatus,
    PlanCode,
    Subscription,
    SubscriptionStatus,
    WebhookEvent,
    WebhookEventStatus,
)
from app.services.billing.plans import Plan

RazorpayId = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_]{6,64}$")]
RazorpaySignature = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[a-f0-9]{64}$")]


def _utc(value: datetime | None) -> datetime | None:
    return as_utc(value) if value else None


class PlanResponse(BaseModel):
    code: PlanCode
    name: str
    description: str
    amount_paise: int
    currency: str
    interval: str | None
    trial_days: int
    daily_ai_question_limit: int
    features: list[str]

    @classmethod
    def from_plan(cls, plan: Plan) -> "PlanResponse":
        return cls(
            code=plan.code,
            name=plan.name,
            description=plan.description,
            amount_paise=plan.amount_paise,
            currency=plan.currency,
            interval=plan.interval,
            trial_days=plan.trial_days,
            daily_ai_question_limit=plan.daily_ai_question_limit,
            features=list(plan.features),
        )


class PlanListResponse(BaseModel):
    items: list[PlanResponse]
    billing_enabled: bool


class SubscriptionResponse(BaseModel):
    id: str
    plan_code: PlanCode
    status: SubscriptionStatus
    provider_subscription_id: str
    amount_paise: int
    currency: str
    is_trial: bool
    trial_end: datetime | None
    starts_at: datetime | None
    current_period_start: datetime | None
    current_period_end: datetime | None
    paid_through: datetime | None
    access_until: datetime | None
    cancel_at_period_end: bool
    cancelled_at: datetime | None
    created_at: datetime

    @classmethod
    def from_subscription(cls, subscription: Subscription) -> "SubscriptionResponse":
        return cls(
            id=str(subscription.id),
            plan_code=subscription.plan_code,
            status=subscription.status,
            provider_subscription_id=subscription.provider_subscription_id,
            amount_paise=subscription.amount_paise,
            currency=subscription.currency,
            is_trial=subscription.is_trial,
            trial_end=_utc(subscription.trial_end),
            starts_at=_utc(subscription.starts_at),
            current_period_start=_utc(subscription.current_period_start),
            current_period_end=_utc(subscription.current_period_end),
            paid_through=_utc(subscription.paid_through),
            access_until=_utc(subscription.access_until),
            cancel_at_period_end=subscription.cancel_at_period_end,
            cancelled_at=_utc(subscription.cancelled_at),
            created_at=as_utc(subscription.created_at),
        )


class BillingStatusResponse(BaseModel):
    """What the billing page needs: the effective plan, the subscription behind it and the next action."""

    plan: PlanResponse
    is_trial: bool
    access_until: datetime | None
    subscription: SubscriptionResponse | None
    trial_eligible: bool
    can_checkout: bool
    can_cancel: bool
    billing_enabled: bool


class CheckoutRequest(BaseModel):
    plan_code: PlanCode = PlanCode.PRO


class CheckoutPrefill(BaseModel):
    name: str
    email: str


class CheckoutResponse(BaseModel):
    """Everything Razorpay Checkout needs: ``new Razorpay({key, subscription_id, ...}).open()``."""

    key_id: str
    subscription_id: str
    plan: PlanResponse
    amount_paise: int
    currency: str
    is_trial: bool
    trial_end: datetime | None
    starts_at: datetime | None
    expires_at: datetime | None
    # Razorpay's hosted page for the same subscription, for clients that cannot run Checkout.js.
    checkout_url: str | None
    name: str
    description: str
    prefill: CheckoutPrefill


class CheckoutVerifyRequest(BaseModel):
    razorpay_payment_id: RazorpayId
    razorpay_subscription_id: RazorpayId
    razorpay_signature: RazorpaySignature


class PaymentResponse(BaseModel):
    id: str
    provider_payment_id: str
    subscription_id: str | None
    purpose: PaymentPurpose
    status: PaymentStatus
    amount_paise: int
    amount_refunded_paise: int
    currency: str
    method: str | None
    error_description: str | None
    created_at: datetime
    captured_at: datetime | None

    @classmethod
    def from_payment(cls, payment: Payment) -> "PaymentResponse":
        return cls(
            id=str(payment.id),
            provider_payment_id=payment.provider_payment_id,
            subscription_id=payment.subscription_id,
            purpose=payment.purpose,
            status=payment.status,
            amount_paise=payment.amount_paise,
            amount_refunded_paise=payment.amount_refunded_paise,
            currency=payment.currency,
            method=payment.method,
            error_description=payment.error_description,
            created_at=as_utc(payment.provider_created_at or payment.created_at),
            captured_at=_utc(payment.captured_at),
        )


class PaymentListResponse(BaseModel):
    items: list[PaymentResponse]
    page: int
    page_size: int
    total: int


class WebhookAckResponse(BaseModel):
    status: str


# --- Admin --------------------------------------------------------------------------------------


class AdminSubscriptionResponse(SubscriptionResponse):
    user_id: str
    provider_customer_id: str | None
    paid_count: int
    last_event_at: datetime | None
    last_synced_at: datetime | None
    # Joined from the user record by the admin routes; None when the account no longer exists.
    user_name: str | None = None
    user_email: str | None = None

    @classmethod
    def from_subscription(cls, subscription: Subscription, user: User | None = None) -> "AdminSubscriptionResponse":
        base = SubscriptionResponse.from_subscription(subscription).model_dump()
        return cls(
            **base,
            user_id=subscription.user_id,
            provider_customer_id=subscription.provider_customer_id,
            paid_count=subscription.paid_count,
            last_event_at=_utc(subscription.last_event_at),
            last_synced_at=_utc(subscription.last_synced_at),
            user_name=user.full_name if user else None,
            user_email=user.email if user else None,
        )


class AdminSubscriptionListResponse(BaseModel):
    items: list[AdminSubscriptionResponse]
    page: int
    page_size: int
    total: int


class WebhookEventResponse(BaseModel):
    id: str
    event_id: str
    event_type: str
    status: WebhookEventStatus
    attempts: int
    result: str | None
    last_error: str | None
    provider_created_at: datetime | None
    received_at: datetime
    processed_at: datetime | None

    @classmethod
    def from_event(cls, event: WebhookEvent) -> "WebhookEventResponse":
        return cls(
            id=str(event.id),
            event_id=event.event_id,
            event_type=event.event_type,
            status=event.status,
            attempts=event.attempts,
            result=event.result,
            last_error=event.last_error,
            provider_created_at=_utc(event.provider_created_at),
            received_at=as_utc(event.received_at),
            processed_at=_utc(event.processed_at),
        )


class WebhookEventListResponse(BaseModel):
    items: list[WebhookEventResponse]
    page: int
    page_size: int
    total: int


class ReconcileResponse(BaseModel):
    checked: int
    updated: int
    expired_checkouts: int
    failed: int
