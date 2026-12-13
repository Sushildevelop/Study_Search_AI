"""Admin dashboard and audit log responses."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.models.billing import PaymentPurpose, PaymentStatus, PlanCode, SubscriptionStatus

DashboardRange = Literal["7d", "30d", "90d"]
RANGE_DAYS: dict[str, int] = {"7d": 7, "30d": 30, "90d": 90}


class Comparison(BaseModel):
    """A value for the selected range and for the same-length range before it."""

    current: int
    previous: int


class UsersSummary(BaseModel):
    total: int
    customers: int
    staff: int
    admins: int
    active: int
    suspended: int
    unverified: int
    new: Comparison


class EngagementSummary(BaseModel):
    questions: Comparison
    # Distinct users who asked at least one AI question.
    learners: Comparison
    chat_sessions: int
    answers: int
    # Share of assistant answers in the range that were grounded in cited NCERT evidence (None without answers).
    grounded_rate: float | None
    avg_latency_ms: int | None
    feedback_positive: int
    feedback_negative: int


class RevenueSummary(BaseModel):
    currency: str
    # Monthly recurring revenue from subscriptions currently in the ACTIVE state.
    mrr_paise: int
    # Captured charges in the range, net of refunds.
    revenue: Comparison
    refunds_paise: int
    paying: int
    trialing: int
    cancelling: int
    at_risk: int
    new_subscriptions: Comparison
    cancellations: int
    # Paying subscribers / customer accounts (None without customers).
    conversion_rate: float | None
    arpu_paise: int | None


class StatusCount(BaseModel):
    status: SubscriptionStatus
    count: int


class DailyPoint(BaseModel):
    date: date
    signups: int
    questions: int
    learners: int
    revenue_paise: int
    new_subscriptions: int


class UserRef(BaseModel):
    user_id: str
    name: str | None
    email: str | None


class SubscriptionRow(UserRef):
    id: str
    plan_code: PlanCode
    status: SubscriptionStatus
    amount_paise: int
    currency: str
    is_trial: bool
    cancel_at_period_end: bool
    trial_end: datetime | None
    current_period_end: datetime | None
    access_until: datetime | None
    created_at: datetime


class PaymentRow(UserRef):
    id: str
    status: PaymentStatus
    purpose: PaymentPurpose
    amount_paise: int
    amount_refunded_paise: int
    currency: str
    method: str | None
    created_at: datetime


class TopLearner(UserRef):
    questions: int


class KnowledgeSummary(BaseModel):
    books: int
    active_books: int
    documents: int
    indexed_documents: int
    chunks: int
    jobs: dict[str, int]


class AttentionItem(BaseModel):
    key: str
    label: str
    count: int
    severity: Literal["info", "warning", "critical"]
    href: str


class AuditEntry(BaseModel):
    id: str
    action: str
    actor_user_id: str | None
    actor_name: str | None
    actor_email: str | None
    target_type: str | None
    target_id: str | None
    ip_address: str | None
    metadata: dict
    created_at: datetime


class ServiceHealth(BaseModel):
    name: Literal["mongodb", "redis", "qdrant"]
    status: Literal["ok", "error"]
    latency_ms: int | None


class AdminDashboardResponse(BaseModel):
    generated_at: datetime
    range: DashboardRange
    range_start: date
    users: UsersSummary
    engagement: EngagementSummary
    revenue: RevenueSummary
    subscription_statuses: list[StatusCount]
    series: list[DailyPoint]
    recent_subscriptions: list[SubscriptionRow]
    recent_payments: list[PaymentRow]
    top_learners: list[TopLearner]
    knowledge: KnowledgeSummary
    attention: list[AttentionItem]
    recent_activity: list[AuditEntry]
    health: list[ServiceHealth]


class AuditLogListResponse(BaseModel):
    items: list[AuditEntry]
    page: int
    page_size: int
    total: int
