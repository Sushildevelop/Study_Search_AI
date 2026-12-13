from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.language import SupportedLanguage
from app.models.auth import RoleName, UserStatus
from app.models.chat import MessageFeedbackValue, ReviewResolution
from app.models.ncert import IngestionStatus
from app.schemas.admin import AuditEntry, Comparison
from app.schemas.insights import ActivityDay, LanguageCount, Streak, TopicCount

StaffRange = Literal["7d", "30d"]


class StaffAccessResponse(BaseModel):
    success: bool = True
    role: RoleName


class StaffUsersResponse(StaffAccessResponse):
    message: str


# --- Overview --------------------------------------------------------------------------------------


class RateComparison(BaseModel):
    current: float | None
    previous: float | None


class QualityDay(BaseModel):
    date: date
    questions: int
    answers: int
    grounded: int
    negative_feedback: int


class FailedJob(BaseModel):
    id: str
    book_name: str | None
    error: str | None
    attempts: int
    updated_at: datetime


class IngestionSummary(BaseModel):
    jobs: dict[IngestionStatus, int]
    recent_failures: list[FailedJob]


class StaffOverviewResponse(BaseModel):
    generated_at: datetime
    range: StaffRange
    range_start: date
    questions: Comparison
    learners: Comparison
    grounded_rate: RateComparison
    avg_latency_ms: int | None
    open_reviews: int
    resolved_reviews: int
    # Customers who used their whole daily quota today.
    learners_at_limit_today: int
    series: list[QualityDay]
    topics: list[TopicCount]
    languages: list[LanguageCount]
    review_preview: list["ReviewItem"]
    ingestion: IngestionSummary


# --- Review queue ------------------------------------------------------------------------------------


class ReviewSource(BaseModel):
    index: int
    book_name: str
    chapter_name: str | None
    page_number: int | None


class ReviewItem(BaseModel):
    id: str
    value: MessageFeedbackValue
    reason: str | None
    comment: str | None
    created_at: datetime
    learner_id: str
    learner_name: str | None
    learner_email: str | None
    message_id: str
    question: str
    answer: str
    grounded: bool
    language: SupportedLanguage
    sources: list[ReviewSource]
    resolution: ReviewResolution | None
    review_note: str | None
    reviewed_by_name: str | None
    reviewed_at: datetime | None


class ReviewListResponse(BaseModel):
    items: list[ReviewItem]
    page: int
    page_size: int
    total: int
    open_total: int


class ReviewResolveRequest(BaseModel):
    resolution: ReviewResolution
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None


# --- Learners ----------------------------------------------------------------------------------------


class LearnerRow(BaseModel):
    user_id: str
    name: str
    email: str
    status: UserStatus
    plan: Literal["free", "pro"]
    joined_at: datetime
    questions_7d: int
    questions_30d: int
    last_active_at: datetime | None


class LearnerListResponse(BaseModel):
    items: list[LearnerRow]
    page: int
    page_size: int
    total: int = Field(ge=0)


StaffOverviewResponse.model_rebuild()


# --- Admin view of staff members ---------------------------------------------------------------------


class StaffMemberRow(BaseModel):
    """A staff account and how much review work it has done, for the admin's staff listing."""

    user_id: str
    name: str
    email: str
    status: UserStatus
    joined_at: datetime
    last_login_at: datetime | None
    reviews_7d: int
    reviews_30d: int
    reviews_total: int
    last_review_at: datetime | None


class StaffMemberListResponse(BaseModel):
    items: list[StaffMemberRow]
    page: int
    page_size: int
    total: int = Field(ge=0)


class StaffMemberProfile(BaseModel):
    user_id: str
    name: str
    email: str
    status: UserStatus
    email_verified: bool
    must_change_password: bool
    joined_at: datetime
    last_login_at: datetime | None


class StaffWorkStats(BaseModel):
    reviews_total: int
    resolved_total: int
    dismissed_total: int
    # Reviews in the last 7 days against the 7 days before.
    week: Comparison
    # Mean time from a learner's rating to this staff member's review, over the last 30 days.
    avg_review_hours: float | None
    last_review_at: datetime | None
    # Days in a row with at least one review, like a learner's question streak.
    streak: Streak
    # The whole team's open queue right now, for context.
    open_queue: int


class StaffWorkspaceResponse(BaseModel):
    """One staff member's work, for an admin: profile, review stats, 12-week activity, recent reviews and actions."""

    member: StaffMemberProfile
    stats: StaffWorkStats
    activity: list[ActivityDay]
    recent_reviews: list["ReviewItem"]
    recent_actions: list[AuditEntry]


StaffWorkspaceResponse.model_rebuild()
