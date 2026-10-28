from datetime import datetime
from typing import Annotated

from beanie import PydanticObjectId
from pydantic import BaseModel, Field, StringConstraints

from app.core.language import DEFAULT_LANGUAGE, SupportedLanguage
from app.models.chat import ChatMessageRole, ChatSessionStatus, MessageFeedbackValue, MessageStatus
from app.schemas.common import PatchModel

SessionTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Subject = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ChatSessionCreate(BaseModel):
    title: SessionTitle | None = None
    language: SupportedLanguage = DEFAULT_LANGUAGE
    class_level: int | None = Field(default=None, ge=1, le=12)
    subject: Subject | None = None
    # Validated as ObjectIds, so a malformed id is a 422 rather than a server error.
    book_id: PydanticObjectId | None = None
    chapter_id: PydanticObjectId | None = None


class ChatSessionUpdate(PatchModel):
    title: SessionTitle | None = None
    status: ChatSessionStatus | None = None
    language: SupportedLanguage | None = None


class ChatMessageRequest(BaseModel):
    # Whitespace-only questions are rejected instead of spending a quota slot.
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)]
    language: SupportedLanguage | None = None


class CitationResponse(BaseModel):
    chunk_id: str
    book_name: str
    chapter_name: str | None = None
    section_name: str | None = None
    page_number: int | None = None
    score: float


class ChatMessageResponse(BaseModel):
    id: str
    role: ChatMessageRole
    content: str
    status: MessageStatus
    sequence: int
    grounded: bool
    language: SupportedLanguage
    citations: list[CitationResponse] = Field(default_factory=list)
    created_at: datetime


class ChatSessionResponse(BaseModel):
    id: str
    title: str
    language: SupportedLanguage
    class_level: int | None
    subject: str | None
    status: ChatSessionStatus
    last_message_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ChatHistoryResponse(BaseModel):
    items: list[ChatMessageResponse]
    page: int
    page_size: int
    total: int


class FeedbackRequest(BaseModel):
    value: MessageFeedbackValue
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None


class SupportedLanguagesResponse(BaseModel):
    languages: list[SupportedLanguage]
    default: SupportedLanguage
