"""Per-user billing state: the billing account and one-time trial eligibility."""

from beanie.operators import Or
from pymongo.errors import DuplicateKeyError

from app.core.clock import utc_now
from app.models.billing import BillingAccount, Subscription


async def get_or_create_account(user_id: str) -> BillingAccount:
    account = await BillingAccount.find_one(BillingAccount.user_id == user_id)
    if account is not None:
        return account
    try:
        return await BillingAccount(user_id=user_id).insert()
    except DuplicateKeyError:
        # Another request created it first.
        return await BillingAccount.find_one(BillingAccount.user_id == user_id)


async def is_trial_eligible(user_id: str) -> bool:
    """One trial per customer, and never after they have already paid or started a trial."""
    account = await BillingAccount.find_one(BillingAccount.user_id == user_id)
    if account is not None and account.trial_consumed_at is not None:
        return False
    previous = await Subscription.find_one(
        Subscription.user_id == user_id,
        Or(Subscription.paid_count > 0, Subscription.trial_started_at != None),  # noqa: E711
    )
    return previous is None


async def consume_trial(user_id: str, subscription_id: str) -> bool:
    """Mark the trial as used. Returns ``False`` when it had already been consumed (idempotent)."""
    await get_or_create_account(user_id)
    now = utc_now()
    result = await BillingAccount.find_one(
        BillingAccount.user_id == user_id,
        BillingAccount.trial_consumed_at == None,  # noqa: E711
    ).update({"$set": {"trial_consumed_at": now, "trial_subscription_id": subscription_id, "updated_at": now}})
    return bool(result and result.modified_count)


async def remember_provider_customer(user_id: str, customer_id: str | None) -> None:
    if not customer_id:
        return
    await get_or_create_account(user_id)
    await BillingAccount.find_one(
        BillingAccount.user_id == user_id,
        BillingAccount.provider_customer_id != customer_id,
    ).update({"$set": {"provider_customer_id": customer_id, "updated_at": utc_now()}})
