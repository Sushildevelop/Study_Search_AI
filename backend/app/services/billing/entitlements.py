"""What a user may do right now, derived from their subscriptions.

A subscription grants Pro while its ``access_until`` lies in the future; the state machine in
``subscriptions`` keeps that field current, so the lookup here is a single indexed query.
"""

from dataclasses import dataclass

from app.core.clock import utc_now
from app.models.auth import RoleName, User
from app.models.billing import Subscription, SubscriptionStatus
from app.services.billing.plans import Plan, free_plan, get_plan


@dataclass(frozen=True)
class Entitlement:
    plan: Plan
    subscription: Subscription | None = None

    @property
    def is_trial(self) -> bool:
        return (
            self.subscription is not None
            and self.subscription.is_trial
            and self.subscription.status == SubscriptionStatus.AUTHENTICATED
        )


async def find_access_subscription(user_id: str) -> Subscription | None:
    """The subscription granting the longest-running access, if any grants access now."""
    return await Subscription.find(
        Subscription.user_id == user_id,
        Subscription.access_until > utc_now(),
    ).sort(-Subscription.access_until).first_or_none()


async def get_entitlement(user: User) -> Entitlement:
    if user.role_name != RoleName.CUSTOMER:
        return Entitlement(plan=free_plan())
    subscription = await find_access_subscription(str(user.id))
    if subscription is None:
        return Entitlement(plan=free_plan())
    return Entitlement(plan=get_plan(subscription.plan_code), subscription=subscription)


async def get_daily_ai_question_limit(user: User) -> int:
    return (await get_entitlement(user)).plan.daily_ai_question_limit
