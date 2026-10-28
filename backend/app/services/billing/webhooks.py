"""Razorpay webhook ingestion.

Every delivery is verified against the webhook secret, then claimed in ``billing_webhook_events`` under its
``X-Razorpay-Event-Id``. Razorpay retries a delivery until it gets a 2xx, so a claimed event that already
succeeded is acknowledged without being processed again, and one that failed is processed on the retry.
Handlers are idempotent on their own as well, so a replay from the admin API is always safe.
"""

from dataclasses import dataclass
from datetime import timedelta
from enum import Enum
import hashlib
import json
import logging
from typing import Any

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import ConflictError, InvalidRequestError
from app.models.billing import Payment, PaymentPurpose, Subscription, WebhookEvent, WebhookEventStatus
from app.services.billing.lifecycle import from_unix
from app.services.billing.notifications import notify_payment
from app.services.billing.payments import record_payment
from app.services.billing.razorpay import get_razorpay_client, verify_webhook_signature
from app.services.billing.subscriptions import apply_subscription_entity, ensure_billing_enabled

logger = logging.getLogger(__name__)

# A delivery still marked "processing" after this long crashed mid-way and may be claimed again.
_STALE_CLAIM_AFTER = timedelta(minutes=5)

SUBSCRIPTION_EVENTS = frozenset({
    "subscription.authenticated",
    "subscription.activated",
    "subscription.charged",
    "subscription.pending",
    "subscription.halted",
    "subscription.cancelled",
    "subscription.completed",
    "subscription.paused",
    "subscription.resumed",
    "subscription.updated",
})
PAYMENT_EVENTS = frozenset({"payment.authorized", "payment.captured", "payment.failed"})
REFUND_EVENTS = frozenset({"refund.created", "refund.processed", "refund.failed"})
HANDLED_EVENTS = SUBSCRIPTION_EVENTS | PAYMENT_EVENTS | REFUND_EVENTS


class WebhookOutcome(str, Enum):
    PROCESSED = "processed"
    IGNORED = "ignored"
    DUPLICATE = "duplicate"


@dataclass(frozen=True)
class _Result:
    status: WebhookEventStatus
    note: str


def _processed(note: str) -> _Result:
    return _Result(WebhookEventStatus.PROCESSED, note)


def _ignored(note: str) -> _Result:
    return _Result(WebhookEventStatus.IGNORED, note)


def _entity(payload: dict[str, Any], name: str) -> dict[str, Any] | None:
    return ((payload.get("payload") or {}).get(name) or {}).get("entity")


# --- Handlers -----------------------------------------------------------------------------------


async def _handle_subscription_event(event_type: str, payload: dict[str, Any]) -> _Result:
    entity = _entity(payload, "subscription")
    if not entity or not entity.get("id"):
        return _ignored("payload has no subscription entity")
    subscription = await Subscription.find_one(Subscription.provider_subscription_id == entity["id"])
    if subscription is None:
        # Created outside this application (for example from the Razorpay dashboard).
        return _ignored(f"unknown subscription {entity['id']}")

    try:
        subscription, transition = await apply_subscription_entity(
            subscription, entity, event_at=from_unix(payload.get("created_at")), source="webhook"
        )
    except ConflictError as exc:
        if exc.code != "subscription_exists":
            raise
        # Retrying cannot fix this; it is kept on the event for an admin to resolve.
        return _ignored(f"{entity['id']} needs review: the user already has another open subscription")
    note = f"{entity['id']} -> {subscription.status.value}" if transition else f"{entity['id']} stale event skipped"

    payment_entity = _entity(payload, "payment")
    if payment_entity and payment_entity.get("id"):
        purpose = PaymentPurpose.CHARGE if event_type == "subscription.charged" else None
        record = await record_payment(
            payment_entity, user_id=subscription.user_id, subscription=subscription, purpose=purpose
        )
        await notify_payment(subscription, record)
        note += f"; payment {payment_entity['id']} {record.payment.status.value}"
    return _processed(note)


async def _subscription_for_payment(entity: dict[str, Any]) -> Subscription | None:
    """Find the subscription a payment belongs to: our own record, the entity, or the invoice it paid."""
    existing = await Payment.find_one(Payment.provider_payment_id == entity["id"])
    if existing is not None and existing.subscription_id:
        return await Subscription.get(PydanticObjectId(existing.subscription_id))
    provider_subscription_id = entity.get("subscription_id")
    if not provider_subscription_id and entity.get("invoice_id"):
        # A RazorpayError here fails the delivery, so Razorpay retries it once the API is reachable.
        invoice = await get_razorpay_client().fetch_invoice(entity["invoice_id"])
        provider_subscription_id = invoice.get("subscription_id")
    if not provider_subscription_id:
        return None
    return await Subscription.find_one(Subscription.provider_subscription_id == provider_subscription_id)


async def _handle_payment_event(payload: dict[str, Any]) -> _Result:
    entity = _entity(payload, "payment")
    if not entity or not entity.get("id"):
        return _ignored("payload has no payment entity")
    subscription = await _subscription_for_payment(entity)
    if subscription is None:
        return _ignored(f"payment {entity['id']} is not linked to a subscription")
    record = await record_payment(entity, user_id=subscription.user_id, subscription=subscription)
    await notify_payment(subscription, record)
    return _processed(f"payment {entity['id']} {record.payment.status.value}")


async def _handle_refund_event(payload: dict[str, Any]) -> _Result:
    refund = _entity(payload, "refund")
    if not refund or not refund.get("payment_id"):
        return _ignored("payload has no refund entity")
    payment = await Payment.find_one(Payment.provider_payment_id == refund["payment_id"])
    if payment is None:
        return _ignored(f"refund for unknown payment {refund['payment_id']}")
    payment_entity = _entity(payload, "payment") or await get_razorpay_client().fetch_payment(refund["payment_id"])
    subscription = (
        await Subscription.get(PydanticObjectId(payment.subscription_id)) if payment.subscription_id else None
    )
    record = await record_payment(payment_entity, user_id=payment.user_id, subscription=subscription)
    return _processed(f"refund {refund.get('id')} on {payment.provider_payment_id}: {record.payment.status.value}")


async def dispatch_event(payload: dict[str, Any]) -> _Result:
    event_type = payload.get("event") or ""
    if event_type in SUBSCRIPTION_EVENTS:
        return await _handle_subscription_event(event_type, payload)
    if event_type in PAYMENT_EVENTS:
        return await _handle_payment_event(payload)
    if event_type in REFUND_EVENTS:
        return await _handle_refund_event(payload)
    return _ignored(f"event type {event_type!r} is not handled")


# --- Delivery bookkeeping -----------------------------------------------------------------------


async def _claim(event_id: str, payload: dict[str, Any]) -> WebhookEvent | None:
    """Claim the event for processing. ``None`` means another delivery already handled or is handling it."""
    try:
        return await WebhookEvent(
            event_id=event_id,
            event_type=payload.get("event") or "unknown",
            payload=payload,
            provider_created_at=from_unix(payload.get("created_at")),
        ).insert()
    except DuplicateKeyError:
        pass
    existing = await WebhookEvent.find_one(WebhookEvent.event_id == event_id)
    if existing is None or existing.status in (WebhookEventStatus.PROCESSED, WebhookEventStatus.IGNORED):
        return None
    if existing.status == WebhookEventStatus.PROCESSING and as_utc(existing.last_attempt_at) > utc_now() - _STALE_CLAIM_AFTER:
        return None
    # Compare-and-set on the attempt counter so only one concurrent retry wins the claim.
    result = await WebhookEvent.find_one(
        WebhookEvent.event_id == event_id, WebhookEvent.attempts == existing.attempts
    ).update({
        "$set": {"status": WebhookEventStatus.PROCESSING.value, "last_attempt_at": utc_now()},
        "$inc": {"attempts": 1},
    })
    if not result or not result.modified_count:
        return None
    return await WebhookEvent.find_one(WebhookEvent.event_id == event_id)


async def _run(event: WebhookEvent) -> _Result:
    try:
        result = await dispatch_event(event.payload)
    except Exception as exc:
        event.status = WebhookEventStatus.FAILED
        event.last_error = f"{type(exc).__name__}: {exc}"[:1000]
        await event.save()
        logger.exception("Webhook %s (%s) failed", event.event_id, event.event_type)
        raise
    event.status = result.status
    event.result = result.note[:1000]
    event.last_error = None
    event.processed_at = utc_now()
    await event.save()
    return result


async def handle_webhook(body: bytes, signature: str | None, event_id: str | None) -> WebhookOutcome:
    """Verify, deduplicate and process one delivery. Raises on processing errors so Razorpay retries."""
    ensure_billing_enabled()
    if not verify_webhook_signature(body, signature, settings.razorpay_webhook_secret):
        logger.warning("Rejected Razorpay webhook with an invalid signature")
        raise InvalidRequestError("Invalid webhook signature.", code="invalid_webhook_signature")
    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise InvalidRequestError("Webhook body is not valid JSON.", code="invalid_webhook_payload") from exc
    if not isinstance(payload, dict):
        raise InvalidRequestError("Webhook body is not a JSON object.", code="invalid_webhook_payload")

    event = await _claim(event_id or hashlib.sha256(body).hexdigest(), payload)
    if event is None:
        return WebhookOutcome.DUPLICATE
    result = await _run(event)
    return WebhookOutcome.PROCESSED if result.status == WebhookEventStatus.PROCESSED else WebhookOutcome.IGNORED


async def replay_event(event: WebhookEvent) -> WebhookEvent:
    """Process a stored event again (admin action). Safe because every handler is idempotent."""
    event.status = WebhookEventStatus.PROCESSING
    event.attempts += 1
    event.last_attempt_at = utc_now()
    await event.save()
    try:
        await _run(event)
    except Exception:
        # Already recorded on the event as ``failed`` with the error; the caller reads it from there.
        pass
    return event
