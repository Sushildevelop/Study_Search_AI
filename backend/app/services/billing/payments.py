"""Recording Razorpay payments. Every write is an idempotent upsert keyed by the Razorpay payment id."""

from dataclasses import dataclass
from typing import Any

from beanie.exceptions import RevisionIdWasChanged
from pymongo.errors import DuplicateKeyError

from app.core.clock import utc_now
from app.core.exceptions import ConflictError
from app.models.billing import Payment, PaymentPurpose, PaymentStatus, Subscription
from app.services.billing.lifecycle import from_unix

# A payment only moves up this ladder; late authorisation can lift a failed payment, nothing lowers one.
_STATUS_RANK = {
    PaymentStatus.CREATED: 0,
    PaymentStatus.FAILED: 1,
    PaymentStatus.AUTHORIZED: 2,
    PaymentStatus.CAPTURED: 3,
    PaymentStatus.REFUNDED: 4,
}
_MAX_ATTEMPTS = 5


@dataclass(frozen=True)
class PaymentRecord:
    payment: Payment
    previous_status: PaymentStatus | None

    @property
    def newly_captured(self) -> bool:
        return self.payment.status == PaymentStatus.CAPTURED and self.previous_status != PaymentStatus.CAPTURED


def infer_purpose(entity: dict[str, Any], subscription: Subscription | None) -> PaymentPurpose:
    """A payment smaller than the plan price is the trial/mandate authorisation, not a cycle charge."""
    if subscription is not None and int(entity.get("amount") or 0) < subscription.amount_paise:
        return PaymentPurpose.AUTHORIZATION
    return PaymentPurpose.CHARGE


def _apply(payment: Payment, entity: dict[str, Any], purpose: PaymentPurpose, subscription: Subscription | None) -> None:
    try:
        status = PaymentStatus(entity.get("status"))
    except ValueError:
        status = payment.status
    if _STATUS_RANK[status] >= _STATUS_RANK[payment.status]:
        if status == PaymentStatus.CAPTURED and payment.captured_at is None:
            payment.captured_at = utc_now()
        if status == PaymentStatus.FAILED and payment.failed_at is None:
            payment.failed_at = utc_now()
        payment.status = status
    if purpose == PaymentPurpose.CHARGE:
        payment.purpose = PaymentPurpose.CHARGE
    if subscription is not None:
        payment.subscription_id = payment.subscription_id or str(subscription.id)
        payment.provider_subscription_id = payment.provider_subscription_id or subscription.provider_subscription_id
    payment.amount_refunded_paise = max(payment.amount_refunded_paise, int(entity.get("amount_refunded") or 0))
    payment.refund_status = entity.get("refund_status") or payment.refund_status
    payment.method = entity.get("method") or payment.method
    payment.provider_invoice_id = entity.get("invoice_id") or payment.provider_invoice_id
    payment.provider_order_id = entity.get("order_id") or payment.provider_order_id
    if entity.get("error_code"):
        payment.error_code = entity.get("error_code")
        payment.error_description = entity.get("error_description")
        payment.error_reason = entity.get("error_reason")
    payment.touch()


async def record_payment(
    entity: dict[str, Any],
    *,
    user_id: str,
    subscription: Subscription | None,
    purpose: PaymentPurpose | None = None,
) -> PaymentRecord:
    payment_id = entity["id"]
    resolved_purpose = purpose or infer_purpose(entity, subscription)
    for _ in range(_MAX_ATTEMPTS):
        payment = await Payment.find_one(Payment.provider_payment_id == payment_id)
        if payment is None:
            payment = Payment(
                user_id=user_id,
                provider_payment_id=payment_id,
                purpose=resolved_purpose,
                status=PaymentStatus.CREATED,
                amount_paise=int(entity.get("amount") or 0),
                currency=entity.get("currency") or "INR",
                provider_created_at=from_unix(entity.get("created_at")),
            )
            _apply(payment, entity, resolved_purpose, subscription)
            try:
                await payment.insert()
            except DuplicateKeyError:
                continue
            return PaymentRecord(payment=payment, previous_status=None)
        previous = payment.status
        _apply(payment, entity, resolved_purpose, subscription)
        try:
            await payment.save()
        except RevisionIdWasChanged:
            continue
        return PaymentRecord(payment=payment, previous_status=previous)
    raise ConflictError("Payment is being updated concurrently. Please retry.", code="payment_busy")
