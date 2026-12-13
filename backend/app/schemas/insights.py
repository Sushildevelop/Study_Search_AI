"""A learner's own progress: streak, activity, topics and recent conversations."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.core.language import SupportedLanguage
from app.models.auth import UserStatus
from app.schemas.admin import Comparison
from app.schemas.usage import UsageStatusResponse


class Streak(BaseModel):
    # Consecutive days with at least one question, ending today (or yesterday, if today has none yet).
    current: int
    longest: int
    active_today: bool


class ActivityDay(BaseModel):
    date: date
    questions: int


class TopicCount(BaseModel):
    book: str
    chapter: str | None
    questions: int


class LanguageCount(BaseModel):
    language: SupportedLanguage
    answers: int


class RecentSession(BaseModel):
    id: str
    title: str
    last_message_at: datetime | None


class LearningInsightsResponse(BaseModel):
    generated_at: datetime
    streak: Streak
    questions_total: int
    # Questions in the last 7 days against the 7 days before.
    week: Comparison
    chats_total: int
    explainers_total: int
    # Share of the learner's answers (last 30 days) grounded in NCERT evidence.
    grounded_rate: float | None
    # The last 84 days (12 weeks), oldest first, for the activity heatmap.
    activity: list[ActivityDay]
    topics: list[TopicCount]
    languages: list[LanguageCount]
    recent_sessions: list[RecentSession]


class LearnerWorkspaceProfile(BaseModel):
    """Who the learner is, shown above their workspace when an admin opens it."""

    user_id: str
    name: str
    email: str
    status: UserStatus
    plan: Literal["free", "pro"]
    language: str
    email_verified: bool
    joined_at: datetime
    last_login_at: datetime | None


class LearnerWorkspaceResponse(BaseModel):
    """One learner's dashboard for an admin: the same data ``/usage/insights`` and ``/usage/me`` give the learner."""

    learner: LearnerWorkspaceProfile
    insights: LearningInsightsResponse
    usage: UsageStatusResponse
