"""Admin dashboard analytics: counts, comparisons, daily series and work queues, computed in MongoDB.

Days are UTC, matching how daily AI quotas are counted. Every figure for the selected range is compared with
the same-length range immediately before it. All queries run concurrently; none loads whole collections.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Any

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.database import connect_mongodb
from app.core.qdrant import ping_qdrant
from app.core.redis import ping_redis
from app.models.auth import AuditLog, RoleName, User, UserStatus
from app.models.billing import (
    Payment,
    PaymentPurpose,
    PaymentStatus,
    Subscription,
    SubscriptionStatus,
    WebhookEvent,
    WebhookEventStatus,
)
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, MessageFeedback, MessageFeedbackValue
from app.models.ncert import IngestionJob, IngestionStatus, NCERTBook, NCERTContentStatus, NCERTDocument
from app.models.usage import AIUsage
from app.schemas.admin import (
    RANGE_DAYS,
    AdminDashboardResponse,
    AttentionItem,
    AuditEntry,
    DailyPoint,
    DashboardRange,
    EngagementSummary,
    KnowledgeSummary,
    PaymentRow,
    RevenueSummary,
    ServiceHealth,
    StatusCount,
    SubscriptionRow,
    TopLearner,
    UsersSummary,
)
from app.services.analytics import COUNTED_USAGE, Window, aggregate, count, day_of, period, split
from app.services.users import users_by_id

RECENT_LIMIT = 8
TOP_LEARNERS = 5
HEALTH_TIMEOUT_SECONDS = 2.0

# Payments that took money; a refunded payment was captured first and is counted net of the refund.
_EARNING_PAYMENTS = [PaymentStatus.CAPTURED.value, PaymentStatus.REFUNDED.value]
_AT_RISK = [SubscriptionStatus.PENDING.value, SubscriptionStatus.HALTED.value, SubscriptionStatus.PAUSED.value]
# Abandoned or never-authorised checkouts are noise in the "recent subscriptions" feed.
_NOT_STARTED = [SubscriptionStatus.CREATED.value, SubscriptionStatus.EXPIRED.value]


# --- Users ----------------------------------------------------------------------------------------


async def _users(window: Window) -> UsersSummary:
    roles, statuses, new = await asyncio.gather(
        aggregate(User, [{"$group": {"_id": "$role_name", "n": {"$sum": 1}}}]),
        aggregate(User, [{"$group": {"_id": "$status", "n": {"$sum": 1}}}]),
        aggregate(User, [
            {"$match": {"created_at": window.both()}},
            {"$group": {"_id": period("created_at", window), "value": {"$sum": 1}}},
        ]),
    )
    by_role = {row["_id"]: row["n"] for row in roles}
    by_status = {row["_id"]: row["n"] for row in statuses}
    return UsersSummary(
        total=sum(by_role.values()),
        customers=by_role.get(RoleName.CUSTOMER.value, 0),
        staff=by_role.get(RoleName.STAFF.value, 0),
        admins=by_role.get(RoleName.ADMIN.value, 0),
        active=by_status.get(UserStatus.ACTIVE.value, 0),
        suspended=by_status.get(UserStatus.SUSPENDED.value, 0),
        unverified=by_status.get(UserStatus.PENDING_VERIFICATION.value, 0),
        new=split(new),
    )


# --- Engagement -----------------------------------------------------------------------------------


async def engagement_summary(window: Window) -> EngagementSummary:
    usage_match = {"created_at": window.both(), "status": {"$in": COUNTED_USAGE}}
    usage, sessions, answers, feedback = await asyncio.gather(
        aggregate(AIUsage, [
            {"$match": usage_match},
            {"$group": {
                "_id": period("created_at", window),
                "value": {"$sum": "$question_count"},
                "users": {"$addToSet": "$user_id"},
            }},
            {"$project": {"value": 1, "learners": {"$size": "$users"}}},
        ]),
        count(ChatSession, {"created_at": window.current()}),
        aggregate(ChatMessage, [
            {"$match": {"role": ChatMessageRole.ASSISTANT.value, "created_at": window.current()}},
            {"$group": {
                "_id": None,
                "answers": {"$sum": 1},
                "grounded": {"$sum": {"$cond": ["$grounded", 1, 0]}},
                "latency": {"$avg": "$latency_ms"},
            }},
        ]),
        aggregate(MessageFeedback, [
            {"$match": {"created_at": window.current()}},
            {"$group": {"_id": "$value", "n": {"$sum": 1}}},
        ]),
    )
    answer_stats = answers[0] if answers else {}
    answer_count = int(answer_stats.get("answers") or 0)
    latency = answer_stats.get("latency")
    votes = {row["_id"]: row["n"] for row in feedback}
    return EngagementSummary(
        questions=split(usage),
        learners=split(usage, "learners"),
        chat_sessions=sessions,
        answers=answer_count,
        grounded_rate=round(answer_stats.get("grounded", 0) / answer_count, 4) if answer_count else None,
        avg_latency_ms=round(latency) if latency is not None else None,
        feedback_positive=votes.get(MessageFeedbackValue.POSITIVE.value, 0),
        feedback_negative=votes.get(MessageFeedbackValue.NEGATIVE.value, 0),
    )


# --- Revenue and subscriptions ----------------------------------------------------------------------


def _earning_match(window_range: dict[str, datetime]) -> dict[str, Any]:
    return {
        "purpose": PaymentPurpose.CHARGE.value,
        "status": {"$in": _EARNING_PAYMENTS},
        "captured_at": window_range,
    }


_NET_AMOUNT = {"$subtract": ["$amount_paise", {"$ifNull": ["$amount_refunded_paise", 0]}]}


async def _revenue(window: Window, customers: int) -> tuple[RevenueSummary, list[StatusCount]]:
    statuses, active, revenue, refunds, started, cancellations = await asyncio.gather(
        aggregate(Subscription, [{"$group": {"_id": "$status", "n": {"$sum": 1}}}]),
        aggregate(Subscription, [
            {"$match": {"status": SubscriptionStatus.ACTIVE.value}},
            {"$group": {
                "_id": None,
                "mrr": {"$sum": "$amount_paise"},
                "paying": {"$sum": 1},
                "cancelling": {"$sum": {"$cond": ["$cancel_at_period_end", 1, 0]}},
            }},
        ]),
        aggregate(Payment, [
            {"$match": _earning_match(window.both())},
            {"$group": {"_id": period("captured_at", window), "value": {"$sum": _NET_AMOUNT}}},
        ]),
        aggregate(Payment, [
            {"$match": _earning_match(window.current())},
            {"$group": {"_id": None, "value": {"$sum": {"$ifNull": ["$amount_refunded_paise", 0]}}}},
        ]),
        aggregate(Subscription, [
            {"$match": {"created_at": window.both(), "status": {"$nin": _NOT_STARTED}}},
            {"$group": {"_id": period("created_at", window), "value": {"$sum": 1}}},
        ]),
        count(Subscription, {"cancelled_at": window.current()}),
    )
    by_status = {row["_id"]: row["n"] for row in statuses}
    totals = active[0] if active else {}
    mrr = int(totals.get("mrr") or 0)
    paying = int(totals.get("paying") or 0)
    summary = RevenueSummary(
        currency=settings.billing_currency,
        mrr_paise=mrr,
        revenue=split(revenue),
        refunds_paise=int(refunds[0]["value"]) if refunds else 0,
        paying=paying,
        trialing=by_status.get(SubscriptionStatus.AUTHENTICATED.value, 0),
        cancelling=int(totals.get("cancelling") or 0),
        at_risk=sum(by_status.get(status, 0) for status in _AT_RISK),
        new_subscriptions=split(started),
        cancellations=cancellations,
        conversion_rate=round(paying / customers, 4) if customers else None,
        arpu_paise=round(mrr / paying) if paying else None,
    )
    breakdown = [
        StatusCount(status=status, count=by_status.get(status.value, 0))
        for status in SubscriptionStatus
        if by_status.get(status.value)
    ]
    return summary, breakdown


# --- Daily series -----------------------------------------------------------------------------------


async def _series(window: Window) -> list[DailyPoint]:
    current = window.current()
    signups, usage, revenue, started = await asyncio.gather(
        aggregate(User, [
            {"$match": {"created_at": current}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": 1}}},
        ]),
        aggregate(AIUsage, [
            {"$match": {"created_at": current, "status": {"$in": COUNTED_USAGE}}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": "$question_count"}, "users": {"$addToSet": "$user_id"}}},
            {"$project": {"n": 1, "learners": {"$size": "$users"}}},
        ]),
        aggregate(Payment, [
            {"$match": _earning_match(current)},
            {"$group": {"_id": day_of("captured_at"), "n": {"$sum": _NET_AMOUNT}}},
        ]),
        aggregate(Subscription, [
            {"$match": {"created_at": current, "status": {"$nin": _NOT_STARTED}}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": 1}}},
        ]),
    )
    signups_by_day = {row["_id"]: row["n"] for row in signups}
    usage_by_day = {row["_id"]: row for row in usage}
    revenue_by_day = {row["_id"]: row["n"] for row in revenue}
    started_by_day = {row["_id"]: row["n"] for row in started}

    points = []
    for offset in range(window.days):
        day = window.start_day + timedelta(days=offset)
        key = day.isoformat()
        day_usage = usage_by_day.get(key, {})
        points.append(DailyPoint(
            date=day,
            signups=signups_by_day.get(key, 0),
            questions=int(day_usage.get("n") or 0),
            learners=int(day_usage.get("learners") or 0),
            revenue_paise=int(revenue_by_day.get(key) or 0),
            new_subscriptions=started_by_day.get(key, 0),
        ))
    return points


# --- Lists ------------------------------------------------------------------------------------------


def _user_fields(user_id: str | None, users: dict[str, User]) -> dict[str, str | None]:
    user = users.get(user_id or "")
    return {"name": user.full_name if user else None, "email": user.email if user else None}


def _utc(value: datetime | None) -> datetime | None:
    return as_utc(value) if value else None


def subscription_row(subscription: Subscription, users: dict[str, User]) -> SubscriptionRow:
    return SubscriptionRow(
        id=str(subscription.id),
        user_id=subscription.user_id,
        **_user_fields(subscription.user_id, users),
        plan_code=subscription.plan_code,
        status=subscription.status,
        amount_paise=subscription.amount_paise,
        currency=subscription.currency,
        is_trial=subscription.is_trial,
        cancel_at_period_end=subscription.cancel_at_period_end,
        trial_end=_utc(subscription.trial_end),
        current_period_end=_utc(subscription.current_period_end),
        access_until=_utc(subscription.access_until),
        created_at=as_utc(subscription.created_at),
    )


def audit_entry(log: AuditLog, users: dict[str, User]) -> AuditEntry:
    fields = _user_fields(log.actor_user_id, users)
    return AuditEntry(
        id=str(log.id),
        action=log.action,
        actor_user_id=log.actor_user_id,
        actor_name=fields["name"],
        actor_email=fields["email"],
        target_type=log.target_type,
        target_id=log.target_id,
        ip_address=log.ip_address,
        metadata=log.metadata,
        created_at=as_utc(log.created_at),
    )


async def _lists(window: Window) -> tuple[list[SubscriptionRow], list[PaymentRow], list[TopLearner], list[AuditEntry]]:
    subscriptions, payments, learners, activity = await asyncio.gather(
        Subscription.find({"status": {"$nin": _NOT_STARTED}})
        .sort(-Subscription.created_at, -Subscription.id).limit(RECENT_LIMIT).to_list(),
        Payment.find({"purpose": PaymentPurpose.CHARGE.value})
        .sort(-Payment.created_at, -Payment.id).limit(RECENT_LIMIT).to_list(),
        aggregate(AIUsage, [
            {"$match": {"created_at": window.current(), "status": {"$in": COUNTED_USAGE}}},
            {"$group": {"_id": "$user_id", "n": {"$sum": "$question_count"}}},
            {"$sort": {"n": -1}},
            {"$limit": TOP_LEARNERS},
        ]),
        AuditLog.find_all().sort(-AuditLog.created_at, -AuditLog.id).limit(RECENT_LIMIT).to_list(),
    )
    ids = (
        {item.user_id for item in subscriptions}
        | {item.user_id for item in payments}
        | {row["_id"] for row in learners}
        | {item.actor_user_id for item in activity if item.actor_user_id}
    )
    users = await users_by_id(ids)
    payment_rows = [
        PaymentRow(
            id=str(item.id),
            user_id=item.user_id,
            **_user_fields(item.user_id, users),
            status=item.status,
            purpose=item.purpose,
            amount_paise=item.amount_paise,
            amount_refunded_paise=item.amount_refunded_paise,
            currency=item.currency,
            method=item.method,
            created_at=as_utc(item.captured_at or item.created_at),
        )
        for item in payments
    ]
    top = [TopLearner(user_id=row["_id"], **_user_fields(row["_id"], users), questions=row["n"]) for row in learners]
    return (
        [subscription_row(item, users) for item in subscriptions],
        payment_rows,
        top,
        [audit_entry(item, users) for item in activity],
    )


# --- Knowledge base and work queues ------------------------------------------------------------------


async def _knowledge() -> KnowledgeSummary:
    current_books = {"is_current_version": True}
    books, active_books, documents, indexed, chunks, jobs = await asyncio.gather(
        count(NCERTBook, current_books),
        count(NCERTBook, {**current_books, "status": NCERTContentStatus.ACTIVE.value}),
        count(NCERTDocument, {}),
        count(NCERTDocument, {"ingestion_status": IngestionStatus.COMPLETED.value}),
        aggregate(NCERTDocument, [
            {"$match": {"ingestion_status": IngestionStatus.COMPLETED.value, "status": NCERTContentStatus.ACTIVE.value}},
            {"$group": {"_id": None, "n": {"$sum": "$chunk_count"}}},
        ]),
        aggregate(IngestionJob, [{"$group": {"_id": "$status", "n": {"$sum": 1}}}]),
    )
    return KnowledgeSummary(
        books=books,
        active_books=active_books,
        documents=documents,
        indexed_documents=indexed,
        chunks=int(chunks[0]["n"]) if chunks else 0,
        jobs={status.value: next((row["n"] for row in jobs if row["_id"] == status.value), 0) for status in IngestionStatus},
    )


async def _attention(window: Window, users: UsersSummary, revenue: RevenueSummary, knowledge: KnowledgeSummary) -> list[AttentionItem]:
    failed_webhooks, failed_payments = await asyncio.gather(
        count(WebhookEvent, {"status": WebhookEventStatus.FAILED.value}),
        count(Payment, {"status": PaymentStatus.FAILED.value, "created_at": window.current()}),
    )
    candidates = [
        AttentionItem(key="failed_webhooks", label="Webhook deliveries failed", count=failed_webhooks,
                      severity="critical", href="/admin/billing?tab=webhooks"),
        AttentionItem(key="at_risk_subscriptions", label="Subscriptions with failing renewals", count=revenue.at_risk,
                      severity="critical", href="/admin/billing"),
        AttentionItem(key="failed_ingestion", label="NCERT ingestion jobs failed",
                      count=knowledge.jobs.get(IngestionStatus.FAILED.value, 0), severity="warning", href="/admin/library"),
        AttentionItem(key="failed_payments", label="Payments failed in this range", count=failed_payments,
                      severity="warning", href="/admin/billing"),
        AttentionItem(key="suspended_users", label="Suspended accounts", count=users.suspended,
                      severity="info", href="/admin/users?status=suspended"),
        AttentionItem(key="unverified_users", label="Accounts awaiting email verification", count=users.unverified,
                      severity="info", href="/admin/users?status=pending_verification"),
    ]
    return [item for item in candidates if item.count > 0]


# --- Health -----------------------------------------------------------------------------------------


async def _probe(name: str, check: Callable[[], Awaitable[Any]]) -> ServiceHealth:
    started = time.perf_counter()
    try:
        await asyncio.wait_for(check(), timeout=HEALTH_TIMEOUT_SECONDS)
    except Exception:
        return ServiceHealth(name=name, status="error", latency_ms=None)
    return ServiceHealth(name=name, status="ok", latency_ms=round((time.perf_counter() - started) * 1000))


async def service_health() -> list[ServiceHealth]:
    return list(await asyncio.gather(
        _probe("mongodb", connect_mongodb),
        _probe("redis", ping_redis),
        _probe("qdrant", ping_qdrant),
    ))


# --- Entry point ------------------------------------------------------------------------------------


async def build_dashboard(range_key: DashboardRange, *, now: datetime | None = None) -> AdminDashboardResponse:
    window = Window(RANGE_DAYS[range_key], now or utc_now())
    users, engagement, series, lists, knowledge, health = await asyncio.gather(
        _users(window),
        engagement_summary(window),
        _series(window),
        _lists(window),
        _knowledge(),
        service_health(),
    )
    revenue, statuses = await _revenue(window, users.customers)
    subscriptions, payments, learners, activity = lists
    return AdminDashboardResponse(
        generated_at=window.now,
        range=range_key,
        range_start=window.start_day,
        users=users,
        engagement=engagement,
        revenue=revenue,
        subscription_statuses=statuses,
        series=series,
        recent_subscriptions=subscriptions,
        recent_payments=payments,
        top_learners=learners,
        knowledge=knowledge,
        attention=await _attention(window, users, revenue, knowledge),
        recent_activity=activity,
        health=health,
    )
