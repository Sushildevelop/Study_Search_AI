from datetime import date, datetime
from enum import Enum

from beanie import Document
from pydantic import Field


class AIUsageStatus(str, Enum):
    RESERVED = "reserved"
    COMPLETED = "completed"
    FAILED = "failed"


class AIUsage(Document):
    user_id: str
    usage_date: date
    request_id: str
    question_count: int = Field(default=1, ge=1)
    status: AIUsageStatus = AIUsageStatus.RESERVED
    model_name: str | None = None
    latency_ms: int | None = None
    session_id: str | None = None
    message_id: str | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: datetime | None = None

    class Settings:
        name = "ai_usage"
        indexes = [
            [("user_id", 1), ("usage_date", 1)],
            [("user_id", 1), ("created_at", -1)],
            "request_id",
            "status",
        ]


class DailyUserUsage(Document):
    user_id: str
    usage_date: date
    ai_questions_used: int = Field(default=0, ge=0)
    ai_question_limit: int = Field(default=50, ge=0)
    first_request_at: datetime | None = None
    last_request_at: datetime | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "daily_user_usage"
        indexes = [
            [("user_id", 1), ("usage_date", 1)],
            [("usage_date", 1), ("ai_questions_used", -1)],
        ]
