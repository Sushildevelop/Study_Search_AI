from datetime import date, datetime
from enum import Enum

from beanie import Document
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.core.clock import utc_now


class AIUsageStatus(str, Enum):
    RESERVED = "reserved"
    COMPLETED = "completed"
    FAILED = "failed"


class AIUsage(Document):
    """One AI question: reserved against the quota, then completed or failed."""

    user_id: str
    usage_date: date
    request_id: str
    question_count: int = Field(default=1, ge=1)
    status: AIUsageStatus = AIUsageStatus.RESERVED
    model_name: str | None = None
    latency_ms: int | None = None
    session_id: str | None = None
    message_id: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: datetime | None = None

    class Settings:
        name = "ai_usage"
        indexes = [
            IndexModel([("request_id", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("usage_date", ASCENDING)]),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
            "status",
        ]


class DailyUserUsage(Document):
    """Per-user daily counter mirrored from Redis (the source of truth) for history and reporting."""

    user_id: str
    usage_date: date
    ai_questions_used: int = Field(default=0, ge=0)
    ai_question_limit: int = Field(default=50, ge=0)
    first_request_at: datetime | None = None
    last_request_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "daily_user_usage"
        indexes = [
            # One row per user per day; the usage service upserts against it.
            IndexModel([("user_id", ASCENDING), ("usage_date", ASCENDING)], unique=True),
            IndexModel([("usage_date", ASCENDING), ("ai_questions_used", DESCENDING)]),
        ]
