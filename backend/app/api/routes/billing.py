import re
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Header, Query, Request, status
from fastapi.responses import JSONResponse

from app.api.dependencies import client_info, current_user, require_permission
from app.core.clock import as_utc
from app.core.config import settings
from app.core.exceptions import AppError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.models.auth import User
from app.models.billing import Payment, Subscription, SubscriptionStatus, WebhookEvent, WebhookEventStatus
from app.schemas.billing import (
    AdminSubscriptionListResponse,
    AdminSubscriptionResponse,
    BillingStatusResponse,
    CheckoutPrefill,
    CheckoutRequest,
    CheckoutResponse,
    CheckoutVerifyRequest,
    PaymentListResponse,
    PaymentResponse,
    PlanListResponse,
    PlanResponse,
    ReconcileResponse,
    SubscriptionResponse,
    WebhookAckResponse,
    WebhookEventListResponse,
    WebhookEventResponse,
)
from app.services.auth.context import ClientInfo
from app.services.billing import subscriptions as billing
from app.services.billing.plans import list_plans
from app.services.billing.webhooks import handle_webhook, replay_event
from app.services.users import users_by_id

router = APIRouter(prefix="/billing", tags=["Billing"])
admin_router = APIRouter(prefix="/admin/billing", tags=["Admin"])

Client = Annotated[ClientInfo, Depends(client_info)]
WEBHOOK_PATH = "/api/v1/billing/webhooks/razorpay"
# Bound on users matched by an admin search before filtering their subscriptions.
SEARCH_USER_LIMIT = 200


async def _billing_overview(user: User) -> BillingStatusResponse:
    overview = await billing.get_overview(user)
    access = overview.entitlement.subscription
    return BillingStatusResponse(
        plan=PlanResponse.from_plan(overview.entitlement.plan),
        is_trial=overview.entitlement.is_trial,
        access_until=as_utc(access.access_until) if access and access.access_until else None,
        subscription=SubscriptionResponse.from_subscription(overview.subscription) if overview.subscription else None,
        trial_eligible=overview.trial_eligible,
        can_checkout=overview.can_checkout,
        can_cancel=overview.can_cancel,
        billing_enabled=settings.billing_enabled,
    )


@router.get("/plans", response_model=PlanListResponse)
async def plans() -> PlanListResponse:
    """Public pricing; needs no sign-in."""
    return PlanListResponse(items=[PlanResponse.from_plan(plan) for plan in list_plans()],
                            billing_enabled=settings.billing_enabled)


@router.get("/me", response_model=BillingStatusResponse)
async def my_billing(user: Annotated[User, Depends(current_user)]) -> BillingStatusResponse:
    return await _billing_overview(user)


@router.post("/checkout", response_model=CheckoutResponse, status_code=status.HTTP_201_CREATED)
async def checkout(
    data: CheckoutRequest,
    request: Request,
    client: Client,
    user: Annotated[User, Depends(current_user)],
) -> CheckoutResponse:
    await enforce_rate_limit(request, bucket="billing-checkout", limit=10, identifier=str(user.id))
    session = await billing.start_checkout(user, data.plan_code, client)
    subscription = session.subscription
    return CheckoutResponse(
        key_id=session.key_id,
        subscription_id=subscription.provider_subscription_id,
        plan=PlanResponse.from_plan(session.plan),
        amount_paise=subscription.amount_paise,
        currency=subscription.currency,
        is_trial=subscription.is_trial,
        trial_end=as_utc(subscription.trial_end) if subscription.trial_end else None,
        starts_at=as_utc(subscription.starts_at) if subscription.starts_at else None,
        expires_at=as_utc(subscription.checkout_expires_at) if subscription.checkout_expires_at else None,
        checkout_url=subscription.checkout_url,
        name=settings.app_name,
        description=f"{session.plan.name} plan - monthly",
        prefill=CheckoutPrefill(name=user.full_name, email=user.email),
    )


@router.post("/checkout/verify", response_model=BillingStatusResponse)
async def verify_checkout(
    data: CheckoutVerifyRequest,
    request: Request,
    client: Client,
    user: Annotated[User, Depends(current_user)],
) -> BillingStatusResponse:
    await enforce_rate_limit(request, bucket="billing-verify", limit=20, identifier=str(user.id))
    await billing.verify_checkout(
        user,
        payment_id=data.razorpay_payment_id,
        subscription_id=data.razorpay_subscription_id,
        signature=data.razorpay_signature,
        client=client,
    )
    return await _billing_overview(user)


@router.post("/subscription/cancel", response_model=BillingStatusResponse)
async def cancel_subscription(
    request: Request,
    client: Client,
    user: Annotated[User, Depends(current_user)],
) -> BillingStatusResponse:
    await enforce_rate_limit(request, bucket="billing-cancel", limit=10, identifier=str(user.id))
    await billing.cancel_subscription(user, client)
    return await _billing_overview(user)


@router.get("/payments", response_model=PaymentListResponse)
async def my_payments(
    user: Annotated[User, Depends(current_user)],
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
) -> PaymentListResponse:
    query = Payment.find(Payment.user_id == str(user.id))
    total = await query.count()
    items = await query.sort(-Payment.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return PaymentListResponse(items=[PaymentResponse.from_payment(item) for item in items],
                               page=page, page_size=page_size, total=total)


@router.post("/webhooks/razorpay", response_model=WebhookAckResponse, include_in_schema=False)
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Annotated[str | None, Header()] = None,
    x_razorpay_event_id: Annotated[str | None, Header()] = None,
):
    """Signature-verified, idempotent. Non-2xx makes Razorpay retry, so only processing failures return 500."""
    body = await request.body()
    try:
        outcome = await handle_webhook(body, x_razorpay_signature, x_razorpay_event_id)
    except AppError:
        raise
    except Exception:
        return JSONResponse(status_code=500, content={"detail": "Webhook processing failed.", "code": "webhook_failed"})
    return WebhookAckResponse(status=outcome.value)


# --- Admin --------------------------------------------------------------------------------------


@admin_router.get("/subscriptions", response_model=AdminSubscriptionListResponse)
async def admin_list_subscriptions(
    _: Annotated[User, Depends(require_permission("billing:read"))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    status_filter: Annotated[list[SubscriptionStatus] | None, Query(alias="status")] = None,
    user_id: str | None = Query(None, max_length=64),
    q: str | None = Query(None, max_length=120, description="Customer email or name, or a Razorpay subscription id"),
) -> AdminSubscriptionListResponse:
    query: dict[str, object] = {}
    if status_filter:
        query["status"] = {"$in": [item.value for item in status_filter]}
    if user_id:
        query["user_id"] = user_id
    if q and q.strip():
        needle = q.strip()
        pattern = {"$regex": re.escape(needle), "$options": "i"}
        matches = await User.find({"$or": [{"email": pattern}, {"full_name": pattern}]}).limit(SEARCH_USER_LIMIT).to_list()
        query["$or"] = [
            {"user_id": {"$in": [str(user.id) for user in matches]}},
            {"provider_subscription_id": needle},
        ]
    finder = Subscription.find(query)
    total = await finder.count()
    items = await finder.sort(-Subscription.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    users = await users_by_id({item.user_id for item in items})
    return AdminSubscriptionListResponse(
        items=[AdminSubscriptionResponse.from_subscription(item, users.get(item.user_id)) for item in items],
        page=page, page_size=page_size, total=total,
    )


async def _subscription_or_404(subscription_id: str) -> Subscription:
    subscription = (
        await Subscription.get(PydanticObjectId(subscription_id)) if PydanticObjectId.is_valid(subscription_id)
        else await Subscription.find_one(Subscription.provider_subscription_id == subscription_id)
    )
    if subscription is None:
        raise NotFoundError("Subscription not found.", code="subscription_not_found")
    return subscription


async def _admin_subscription(subscription: Subscription) -> AdminSubscriptionResponse:
    users = await users_by_id({subscription.user_id})
    return AdminSubscriptionResponse.from_subscription(subscription, users.get(subscription.user_id))


@admin_router.get("/subscriptions/{subscription_id}", response_model=AdminSubscriptionResponse)
async def admin_get_subscription(
    subscription_id: str,
    _: Annotated[User, Depends(require_permission("billing:read"))],
) -> AdminSubscriptionResponse:
    return await _admin_subscription(await _subscription_or_404(subscription_id))


@admin_router.post("/subscriptions/{subscription_id}/sync", response_model=AdminSubscriptionResponse)
async def admin_sync_subscription(
    subscription_id: str,
    _: Annotated[User, Depends(require_permission("billing:manage"))],
) -> AdminSubscriptionResponse:
    billing.ensure_billing_enabled()
    subscription = await billing.sync_subscription(await _subscription_or_404(subscription_id), source="admin")
    return await _admin_subscription(subscription)


@admin_router.post("/reconcile", response_model=ReconcileResponse)
async def admin_reconcile(_: Annotated[User, Depends(require_permission("billing:manage"))]) -> ReconcileResponse:
    billing.ensure_billing_enabled()
    report = await billing.reconcile_subscriptions()
    return ReconcileResponse(**report.__dict__)


@admin_router.get("/webhook-events", response_model=WebhookEventListResponse)
async def admin_webhook_events(
    _: Annotated[User, Depends(require_permission("billing:read"))],
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    status_filter: Annotated[WebhookEventStatus | None, Query(alias="status")] = None,
    event_type: str | None = Query(None, max_length=64),
) -> WebhookEventListResponse:
    filters = []
    if status_filter:
        filters.append(WebhookEvent.status == status_filter)
    if event_type:
        filters.append(WebhookEvent.event_type == event_type)
    query = WebhookEvent.find(*filters)
    total = await query.count()
    items = await query.sort(-WebhookEvent.received_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return WebhookEventListResponse(items=[WebhookEventResponse.from_event(item) for item in items],
                                    page=page, page_size=page_size, total=total)


@admin_router.post("/webhook-events/{event_id}/replay", response_model=WebhookEventResponse)
async def admin_replay_webhook_event(
    event_id: str,
    _: Annotated[User, Depends(require_permission("billing:manage"))],
) -> WebhookEventResponse:
    billing.ensure_billing_enabled()
    event = await WebhookEvent.find_one(WebhookEvent.event_id == event_id)
    if event is None:
        raise NotFoundError("Webhook event not found.", code="webhook_event_not_found")
    return WebhookEventResponse.from_event(await replay_event(event))
