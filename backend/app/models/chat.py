from datetime import datetime
from enum import Enum

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import ASCENDING, IndexModel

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


class MessageFeedback(Document):
    message_id: PydanticObjectId
    session_id: PydanticObjectId
    user_id: str
    value: MessageFeedbackValue
    reason: str | None = None
    comment: str | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "message_feedback"
        indexes = [
            # One rating per user per message; a second rating updates the first.
            IndexModel([("message_id", ASCENDING), ("user_id", ASCENDING)], unique=True),
            "session_id",
            "user_id",
            "created_at",
        ]
