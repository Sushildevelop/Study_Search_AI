"""Customer emails for billing events. Each is sent once because callers only notify on a state change."""

import logging

from app.core.clock import as_utc
from app.models.auth import User
from app.models.billing import Payment, PaymentPurpose, Subscription, SubscriptionStatus
from app.services.billing.lifecycle import Transition
from app.services.billing.payments import PaymentRecord
from app.services.billing.plans import get_plan
from app.services.email import queue_email
from app.services.email_templates import (
    payment_failed_email,
    payment_receipt_email,
    subscription_cancelled_email,
    subscription_halted_email,
    trial_started_email,
)

logger = logging.getLogger(__name__)


async def _recipient(user_id: str) -> User | None:
    user = await User.get(user_id)
    if user is None:
        logger.warning("Billing email skipped: user %s not found", user_id)
    return user


async def notify_transition(subscription: Subscription, transition: Transition) -> None:
    if not transition.changed:
        return
    user = await _recipient(subscription.user_id)
    if user is None:
        return
    plan_name = get_plan(subscription.plan_code).name
    access_until = as_utc(subscription.access_until) if subscription.access_until else None
    if transition.entered(SubscriptionStatus.AUTHENTICATED) and subscription.is_trial and subscription.trial_end:
        queue_email(trial_started_email(
            user.email, user.full_name, plan_name, as_utc(subscription.trial_end),
            subscription.amount_paise, subscription.currency,
        ))
    elif transition.entered(SubscriptionStatus.PENDING):
        queue_email(payment_failed_email(user.email, user.full_name, plan_name, access_until))
    elif transition.entered(SubscriptionStatus.HALTED):
        queue_email(subscription_halted_email(user.email, user.full_name, plan_name))
    elif transition.entered(SubscriptionStatus.CANCELLED) and transition.previous != SubscriptionStatus.CREATED:
        # An abandoned checkout is cancelled too, but the customer never subscribed.
        queue_email(subscription_cancelled_email(user.email, user.full_name, plan_name, access_until))


async def notify_payment(subscription: Subscription | None, record: PaymentRecord) -> None:
    payment: Payment = record.payment
    if not record.newly_captured or payment.purpose != PaymentPurpose.CHARGE:
        return
    user = await _recipient(payment.user_id)
    if user is None:
        return
    plan_name = get_plan(subscription.plan_code).name if subscription else "your plan"
    paid_until = as_utc(subscription.paid_through) if subscription and subscription.paid_through else None
    queue_email(payment_receipt_email(
        user.email, user.full_name, plan_name, payment.amount_paise, payment.currency,
        payment.provider_payment_id, paid_until,
    ))
