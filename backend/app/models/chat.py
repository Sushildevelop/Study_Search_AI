from datetime import datetime
from enum import Enum

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.core.clock import utc_now

from app.core.language import DEFAULT_LANGUAGE, SupportedLanguage


class ChatSessionStatus(str, Enum):
    ACTIVE = "active"
    ARCHIVED = "archived"


class ChatMessageRole(str, Enum):
    USER = "user"
    ASSISTANT = "assistant"


class MessageStatus(str, Enum):
    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"


class ChatSession(Document):
    user_id: str
    title: str = "New chat"
    language: SupportedLanguage = DEFAULT_LANGUAGE
    class_level: int | None = Field(default=None, ge=1, le=12)
    subject: str | None = None
    book_id: PydanticObjectId | None = None
    chapter_id: PydanticObjectId | None = None
    status: ChatSessionStatus = ChatSessionStatus.ACTIVE
    last_message_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "chat_sessions"
        indexes = ["user_id", "status", "last_message_at", "updated_at"]


class ChatMessage(Document):
    session_id: PydanticObjectId
    user_id: str
    role: ChatMessageRole
    content: str
    status: MessageStatus = MessageStatus.COMPLETED
    sequence: int = Field(ge=0)
    language: SupportedLanguage = SupportedLanguage.ENGLISH
    citations: list[dict] = Field(default_factory=list)
    grounded: bool = False
    model_name: str | None = None
    retrieval_count: int = 0
    latency_ms: int | None = None
    # Retrieval and generation diagnostics (chunk ids, scores, timings, tokens). Internal: never returned
    # by the student API and never containing document text.
    diagnostics: dict = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "chat_messages"
        indexes = [
            [("session_id", 1), ("sequence", 1)],
            [("session_id", 1), ("created_at", 1)],
            "user_id",
            "status",
        ]


class MessageFeedbackValue(str, Enum):
    POSITIVE = "positive"
    NEGATIVE = "negative"


class ReviewResolution(str, Enum):
    # The answer was wrong or unhelpful and the cause was handled (content fixed, issue filed).
    RESOLVED = "resolved"
    # The rating needs no action (the answer was correct, or the question was out of scope).
    DISMISSED = "dismissed"


class MessageFeedback(Document):
    message_id: PydanticObjectId
    session_id: PydanticObjectId
    user_id: str
    value: MessageFeedbackValue
    reason: str | None = None
    comment: str | None = None
    # Staff review of negative ratings. Re-rating a message reopens it.
    resolution: ReviewResolution | None = None
    review_note: str | None = None
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "message_feedback"
        indexes = [
            # One rating per user per message; a second rating updates the first.
            IndexModel([("message_id", ASCENDING), ("user_id", ASCENDING)], unique=True),
            "session_id",
            "user_id",
            "created_at",
            # The staff review queue: open negative ratings, newest first.
            IndexModel([("value", ASCENDING), ("resolution", ASCENDING), ("created_at", DESCENDING)]),
        ]


class ExplainerStatus(str, Enum):
    GENERATING = "generating"
    READY = "ready"
    FAILED = "failed"


class MessageExplainer(Document):
    """The animated storyboard for one assistant answer, generated once and replayed from here."""

    message_id: PydanticObjectId
    session_id: PydanticObjectId
    user_id: str
    language: SupportedLanguage = SupportedLanguage.ENGLISH
    status: ExplainerStatus = ExplainerStatus.GENERATING
    version: str = "storyboard-v1"
    # A validated ``app.animation.storyboard.Storyboard``; empty until READY.
    storyboard: dict = Field(default_factory=dict)
    model_name: str | None = None
    latency_ms: int | None = None
    error: str | None = None
    started_at: datetime = Field(default_factory=utc_now)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "message_explainers"
        indexes = [
            # One explainer per answer; also the lock that stops two generations running at once.
            IndexModel([("message_id", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
            "status",
        ]
