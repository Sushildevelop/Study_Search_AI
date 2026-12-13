from datetime import date, datetime
from enum import Enum

from beanie import Document
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.core.clock import utc_now


class MistakeCheckStatus(str, Enum):
    QUEUED = "queued"
    READING = "reading"
    CHECKING = "checking"
    REVIEWING = "reviewing"
    READY = "ready"
    FAILED = "failed"


PROCESSING_STATUSES = (MistakeCheckStatus.QUEUED, MistakeCheckStatus.READING, MistakeCheckStatus.CHECKING, MistakeCheckStatus.REVIEWING)


class MistakeCheck(Document):
    """One uploaded answer sheet and its mistake report. Page images live on disk under ``storage_key``."""

    user_id: str
    status: MistakeCheckStatus = MistakeCheckStatus.QUEUED
    # Same files + note from the same student return the stored report instead of paying for a new check.
    content_hash: str
    storage_key: str
    page_count: int
    page_sizes: list[dict] = Field(default_factory=list)
    language: str = "en"
    subject_hint: str | None = None
    class_hint: int | None = None
    note: str | None = None
    title: str | None = None
    subject: str | None = None
    class_level: int | None = None
    score: int | None = None
    finding_count: int = 0
    # A validated ``app.mistakes.schemas.Report``; empty until READY.
    report: dict = Field(default_factory=dict)
    # Day the check was charged against (refunds return it to that day's allowance); None when not charged.
    charged_on: date | None = None
    model_name: str | None = None
    model_calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: int | None = None
    error: str | None = None
    started_at: datetime = Field(default_factory=utc_now)
    expires_at: datetime
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "mistake_checks"
        indexes = [
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("user_id", ASCENDING), ("content_hash", ASCENDING)]),
            "status",
            "expires_at",
        ]
