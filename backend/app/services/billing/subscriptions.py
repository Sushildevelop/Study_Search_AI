"""Subscription use cases: checkout, checkout verification, cancellation and syncing with Razorpay.

Writes go through :func:`_apply_entity`, which re-reads the document and retries on a revision conflict, so
a webhook and an API request updating the same subscription concurrently never lose each other's changes.
Side effects (trial consumption, emails, audit) run once, after the state change that caused them is saved.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
import logging
from typing import Any, Callable

from beanie import PydanticObjectId
from beanie.exceptions import RevisionIdWasChanged
from beanie.operators import In, Or
from pymongo.errors import DuplicateKeyError

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    InvalidRequestError,
    NotFoundError,
    PaymentProviderError,
    PermissionDeniedError,
    ServiceUnavailableError,
)
from app.models.auth import RoleName, User
from app.models.billing import (
    OPEN_SUBSCRIPTION_STATUSES,
    PaymentPurpose,
    PlanCode,
    Subscription,
    SubscriptionStatus,
)
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.billing import accounts
from app.services.billing.entitlements import Entitlement, find_access_subscription, get_entitlement
from app.services.billing.lifecycle import Transition, apply_provider_state
from app.services.billing.notifications import notify_payment, notify_transition
from app.services.billing.payments import record_payment
from app.services.billing.plans import Plan, get_plan, pro_plan
from app.services.billing.razorpay import RazorpayError, get_razorpay_client, verify_subscription_signature

logger = logging.getLogger(__name__)

_MAX_WRITE_ATTEMPTS = 5
# Razorpay needs a future start; a scheduled start this close to now is treated as "start immediately".
_MIN_SCHEDULED_START = timedelta(minutes=10)
# A pending checkout this close to expiry is replaced rather than handed back to the browser.
_CHECKOUT_REUSE_MARGIN = timedelta(minutes=5)


@dataclass(frozen=True)
class CheckoutSession:
    subscription: Subscription
    plan: Plan
    key_id: str


def ensure_billing_enabled() -> None:
    if not settings.billing_enabled:
        raise ServiceUnavailableError("Payments are not available right now.", code="billing_unavailable")


def _ensure_customer(user: User) -> None:
    if user.role_name != RoleName.CUSTOMER:
        raise PermissionDeniedError("Only customer accounts can subscribe.", code="billing_customers_only")


def _provider_error(exc: RazorpayError) -> PaymentProviderError:
    return PaymentProviderError(
        "The payment provider could not process the request. Please try again.",
        code="payment_provider_error",
    )


async def find_open_subscription(user_id: str) -> Subscription | None:
    return await Subscription.find_one(Subscription.open_slot == user_id)


async def _mutate(
    subscription_id: PydanticObjectId,
    mutate: Callable[[Subscription], Transition | None],
) -> tuple[Subscription, Transition | None]:
    """Load, mutate and save with optimistic concurrency, retrying when another writer got there first."""
    for _ in range(_MAX_WRITE_ATTEMPTS):
        subscription = await Subscription.get(subscription_id)
        if subscription is None:
            raise NotFoundError("Subscription not found.", code="subscription_not_found")
        transition = mutate(subscription)
        if transition is None:
            return subscription, None
        try:
            await subscription.save()
        except RevisionIdWasChanged:
            continue
        except DuplicateKeyError as exc:
            # Reopening a subscription while another one is open (a halted subscription reactivated after the
            # customer subscribed again). Keep the newer one; this needs a human to look at it.
            logger.error("Subscription %s cannot reopen: user %s has another open subscription",
                         subscription.provider_subscription_id, subscription.user_id)
            raise ConflictError("Another subscription is already open.", code="subscription_exists") from exc
        return subscription, transition
    raise ConflictError("Subscription is being updated concurrently. Please retry.", code="subscription_busy")


async def _after_transition(subscription: Subscription, transition: Transition | None, *, source: str) -> None:
    if transition is None:
        return
    if subscription.trial_started_at is not None:
        await accounts.consume_trial(subscription.user_id, str(subscription.id))
    if subscription.provider_customer_id:
        await accounts.remember_provider_customer(subscription.user_id, subscription.provider_customer_id)
    if transition.changed:
        await record_audit(
            f"billing.subscription.{transition.current.value}",
            actor_user_id=subscription.user_id if source == "customer" else None,
            target_type="subscription",
            target_id=str(subscription.id),
            source=source,
            previous_status=transition.previous.value,
            provider_subscription_id=subscription.provider_subscription_id,
        )
        await notify_transition(subscription, transition)


async def apply_subscription_entity(
    subscription: Subscription,
    entity: dict[str, Any],
    *,
    event_at: datetime | None,
    source: str,
) -> tuple[Subscription, Transition | None]:
    """Apply a Razorpay subscription entity and run the side effects of any resulting transition."""
    updated, transition = await _mutate(
        subscription.id, lambda current: apply_provider_state(current, entity, event_at=event_at)
    )
    await _after_transition(updated, transition, source=source)
    return updated, transition


async def sync_subscription(subscription: Subscription, *, source: str) -> Subscription:
    """Pull the current state from Razorpay; the source of truth when webhooks were missed."""
    try:
        entity = await get_razorpay_client().fetch_subscription(subscription.provider_subscription_id)
    except RazorpayError as exc:
        raise _provider_error(exc) from exc
    updated, _ = await apply_subscription_entity(subscription, entity, event_at=None, source=source)
    return updated


# --- Overview -----------------------------------------------------------------------------------


@dataclass(frozen=True)
class BillingOverview:
    entitlement: Entitlement
    subscription: Subscription | None
    trial_eligible: bool
    can_checkout: bool
    can_cancel: bool


async def get_overview(user: User) -> BillingOverview:
    entitlement = await get_entitlement(user)
    if user.role_name != RoleName.CUSTOMER:
        return BillingOverview(entitlement, None, trial_eligible=False, can_checkout=False, can_cancel=False)
    user_id = str(user.id)
    open_subscription = await find_open_subscription(user_id)
    pending_checkout = open_subscription is not None and open_subscription.status == SubscriptionStatus.CREATED
    # Show the subscription that matters most: the running one, then whatever still grants access, then the
    # most recent one (so a halted or expired plan is still explained).
    subscription = open_subscription if open_subscription is not None and not pending_checkout else None
    subscription = subscription or entitlement.subscription
    if subscription is None:
        subscription = await Subscription.find(Subscription.user_id == user_id).sort(-Subscription.created_at).first_or_none()
    return BillingOverview(
        entitlement=entitlement,
        subscription=subscription,
        trial_eligible=pro_plan().trial_days > 0 and await accounts.is_trial_eligible(user_id),
        can_checkout=settings.billing_enabled and (open_subscription is None or pending_checkout),
        can_cancel=(
            settings.billing_enabled
            and open_subscription is not None
            and not pending_checkout
            and not open_subscription.cancel_at_period_end
        ),
    )


# --- Checkout -----------------------------------------------------------------------------------


async def _close_checkout(subscription: Subscription) -> None:
    """Free the user's open slot held by an unpaid checkout, cancelling it at Razorpay when possible."""
    client = get_razorpay_client()
    try:
        entity = await client.cancel_subscription(subscription.provider_subscription_id, at_cycle_end=False)
    except RazorpayError:
        try:
            entity = await client.fetch_subscription(subscription.provider_subscription_id)
        except RazorpayError:
            entity = None
    if entity is not None:
        subscription, _ = await apply_subscription_entity(subscription, entity, event_at=None, source="checkout")
    if subscription.status == SubscriptionStatus.CREATED:
        # Razorpay could not be reached or still reports it unpaid; it expires there at ``expire_by``.
        def expire(current: Subscription) -> Transition | None:
            if current.status != SubscriptionStatus.CREATED:
                return None
            current.status = SubscriptionStatus.EXPIRED
            current.touch()
            return Transition(previous=SubscriptionStatus.CREATED, current=SubscriptionStatus.EXPIRED)

        await _mutate(subscription.id, expire)


async def _close_halted(user_id: str) -> None:
    """Cancel halted subscriptions before a new checkout so Razorpay can never resume charging them."""
    halted = await Subscription.find(
        Subscription.user_id == user_id, Subscription.status == SubscriptionStatus.HALTED
    ).to_list()
    for subscription in halted:
        try:
            entity = await get_razorpay_client().cancel_subscription(
                subscription.provider_subscription_id, at_cycle_end=False
            )
        except RazorpayError:
            logger.warning("Could not cancel halted subscription %s", subscription.provider_subscription_id)
            continue
        await apply_subscription_entity(subscription, entity, event_at=None, source="checkout")


def _is_reusable_checkout(subscription: Subscription, plan: Plan, now: datetime) -> bool:
    return (
        subscription.status == SubscriptionStatus.CREATED
        and subscription.plan_code == plan.code
        and subscription.checkout_expires_at is not None
        and as_utc(subscription.checkout_expires_at) > now + _CHECKOUT_REUSE_MARGIN
    )


async def start_checkout(user: User, plan_code: PlanCode, client: ClientInfo) -> CheckoutSession:
    ensure_billing_enabled()
    _ensure_customer(user)
    plan = get_plan(plan_code)
    if not plan.is_paid or not plan.provider_plan_id:
        raise InvalidRequestError("This plan does not need a checkout.", code="plan_not_purchasable")

    user_id = str(user.id)
    # Razorpay timestamps have whole-second precision; match it so local and provider dates agree exactly.
    now = utc_now().replace(microsecond=0)
    current = await find_open_subscription(user_id)
    if current is not None:
        if _is_reusable_checkout(current, plan, now):
            # The customer closed the payment window and tried again: hand back the same checkout.
            return CheckoutSession(subscription=current, plan=plan, key_id=settings.razorpay_key_id)
        if current.status != SubscriptionStatus.CREATED:
            raise ConflictError("You already have an active subscription.", code="subscription_exists")
        await _close_checkout(current)
    await _close_halted(user_id)

    trial = plan.trial_days > 0 and await accounts.is_trial_eligible(user_id)
    start_at: datetime | None = None
    if trial:
        start_at = now + timedelta(days=plan.trial_days)
    else:
        # Access that is still running (a cancelled subscription's paid period) is not charged twice:
        # the new subscription starts when it ends.
        running = await find_access_subscription(user_id)
        if running is not None and as_utc(running.access_until) > now + _MIN_SCHEDULED_START:
            start_at = as_utc(running.access_until).replace(microsecond=0)
    expire_by = now + timedelta(minutes=settings.billing_checkout_expire_minutes)

    try:
        entity = await get_razorpay_client().create_subscription(
            plan_id=plan.provider_plan_id,
            total_count=settings.billing_subscription_total_count,
            expire_by=expire_by,
            start_at=start_at,
            notes={"user_id": user_id, "plan_code": plan.code.value},
        )
    except RazorpayError as exc:
        raise _provider_error(exc) from exc

    subscription = Subscription(
        user_id=user_id,
        plan_code=plan.code,
        provider_subscription_id=entity["id"],
        provider_plan_id=plan.provider_plan_id,
        amount_paise=plan.amount_paise,
        currency=plan.currency,
        is_trial=trial,
        trial_end=start_at if trial else None,
        starts_at=None if trial else start_at,
        checkout_url=entity.get("short_url"),
        checkout_expires_at=expire_by,
    )
    try:
        await subscription.insert()
    except DuplicateKeyError as exc:
        # A parallel checkout for the same user won the race; withdraw ours.
        try:
            await get_razorpay_client().cancel_subscription(entity["id"], at_cycle_end=False)
        except RazorpayError:
            logger.warning("Could not cancel duplicate checkout subscription %s", entity["id"])
        raise ConflictError("A checkout is already in progress. Please try again.", code="checkout_in_progress") from exc

    await record_audit(
        "billing.checkout.created",
        actor_user_id=user_id,
        target_type="subscription",
        target_id=str(subscription.id),
        ip_address=client.ip_address,
        plan=plan.code.value,
        trial=trial,
        provider_subscription_id=subscription.provider_subscription_id,
    )
    return CheckoutSession(subscription=subscription, plan=plan, key_id=settings.razorpay_key_id)


async def verify_checkout(
    user: User,
    *,
    payment_id: str,
    subscription_id: str,
    signature: str,
    client: ClientInfo,
) -> Subscription:
    """Confirm a completed Razorpay Checkout so access starts without waiting for the webhook."""
    ensure_billing_enabled()
    user_id = str(user.id)
    subscription = await Subscription.find_one(
        Subscription.provider_subscription_id == subscription_id, Subscription.user_id == user_id
    )
    if subscription is None:
        raise NotFoundError("Subscription not found.", code="subscription_not_found")
    if not verify_subscription_signature(payment_id, subscription_id, signature, settings.razorpay_key_secret):
        await record_audit("billing.checkout.signature_invalid", actor_user_id=user_id, target_type="subscription",
                           target_id=str(subscription.id), ip_address=client.ip_address)
        raise InvalidRequestError("Payment verification failed.", code="invalid_payment_signature")

    subscription = await sync_subscription(subscription, source="customer")
    try:
        payment_entity = await get_razorpay_client().fetch_payment(payment_id)
    except RazorpayError:
        # The webhook records the payment as well, so a failed fetch here loses nothing.
        logger.warning("Could not fetch payment %s after checkout", payment_id)
    else:
        purpose = PaymentPurpose.AUTHORIZATION if subscription.defers_first_charge else PaymentPurpose.CHARGE
        record = await record_payment(payment_entity, user_id=user_id, subscription=subscription, purpose=purpose)
        await notify_payment(subscription, record)

    await record_audit("billing.checkout.verified", actor_user_id=user_id, target_type="subscription",
                       target_id=str(subscription.id), ip_address=client.ip_address, status=subscription.status.value)
    return subscription


# --- Cancellation -------------------------------------------------------------------------------


async def cancel_subscription(user: User, client: ClientInfo) -> Subscription:
    """Cancel the open subscription.

    A running paid period is honoured (cancelled at cycle end); trials, unpaid checkouts and subscriptions with
    a failing renewal are cancelled right away so nothing more is charged. Calling it twice is harmless.
    """
    ensure_billing_enabled()
    subscription = await find_open_subscription(str(user.id))
    if subscription is None:
        raise NotFoundError("You do not have an active subscription.", code="subscription_not_found")
    if subscription.cancel_at_period_end:
        return subscription

    at_cycle_end = subscription.status == SubscriptionStatus.ACTIVE
    try:
        entity = await get_razorpay_client().cancel_subscription(
            subscription.provider_subscription_id, at_cycle_end=at_cycle_end
        )
    except RazorpayError as exc:
        # Usually "already cancelled" after a webhook we have not seen yet: settle from the current state.
        synced = await sync_subscription(subscription, source="customer")
        if synced.status in OPEN_SUBSCRIPTION_STATUSES:
            raise _provider_error(exc) from exc
        return synced

    requested_at = utc_now()

    def apply_cancel(current: Subscription) -> Transition | None:
        transition = apply_provider_state(current, entity, event_at=None)
        current.cancel_at_period_end = at_cycle_end
        current.cancel_requested_at = current.cancel_requested_at or requested_at
        current.touch()
        return transition or Transition(previous=current.status, current=current.status)

    subscription, transition = await _mutate(subscription.id, apply_cancel)
    await _after_transition(subscription, transition, source="customer")
    await record_audit(
        "billing.subscription.cancel_requested",
        actor_user_id=str(user.id),
        target_type="subscription",
        target_id=str(subscription.id),
        ip_address=client.ip_address,
        at_cycle_end=at_cycle_end,
    )
    return subscription


# --- Reconciliation -----------------------------------------------------------------------------


def _utc_or_none(value: datetime | None) -> datetime | None:
    return as_utc(value) if value else None


@dataclass
class ReconcileReport:
    checked: int = 0
    updated: int = 0
    expired_checkouts: int = 0
    failed: int = 0


async def reconcile_subscriptions(*, limit: int = 500) -> ReconcileReport:
    """Re-sync open subscriptions whose access is about to lapse or that never got a webhook.

    Mid-period active subscriptions need nothing; anything near a period or trial boundary, waiting on a
    first charge, or holding an expired checkout is fetched from Razorpay and settled.
    """
    report = ReconcileReport()
    now = utc_now()
    horizon = now + timedelta(hours=24)
    candidates = await Subscription.find(
        In(Subscription.status, [status.value for status in OPEN_SUBSCRIPTION_STATUSES]),
        Or(Subscription.access_until == None, Subscription.access_until <= horizon),  # noqa: E711
    ).sort("+updated_at").limit(limit).to_list()

    for subscription in candidates:
        report.checked += 1
        try:
            if subscription.status == SubscriptionStatus.CREATED:
                expires = subscription.checkout_expires_at
                if expires is not None and as_utc(expires) <= now:
                    await _close_checkout(subscription)
                    report.expired_checkouts += 1
                continue
            previous = (subscription.status, _utc_or_none(subscription.access_until))
            synced = await sync_subscription(subscription, source="reconcile")
            if (synced.status, _utc_or_none(synced.access_until)) != previous:
                report.updated += 1
        except Exception:
            report.failed += 1
            logger.exception("Reconcile failed for subscription %s", subscription.provider_subscription_id)
    return report
