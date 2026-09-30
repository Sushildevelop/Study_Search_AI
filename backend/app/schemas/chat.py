from datetime import datetime
from pydantic import BaseModel, Field
from app.models.chat import ChatSessionStatus, MessageFeedbackValue
from app.core.language import DEFAULT_LANGUAGE, SupportedLanguage


class ChatSessionCreate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    language: SupportedLanguage = DEFAULT_LANGUAGE
    class_level: int | None = Field(default=None, ge=1, le=12)
    subject: str | None = Field(default=None, max_length=100)
    book_id: str | None = None
    chapter_id: str | None = None


class ChatSessionUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    status: ChatSessionStatus | None = None
    language: SupportedLanguage | None = None


class ChatMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=10000)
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
    role: str
    content: str
    status: str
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
    reason: str | None = Field(default=None, max_length=200)
    comment: str | None = Field(default=None, max_length=1000)


class SupportedLanguagesResponse(BaseModel):
    languages: list[SupportedLanguage]
    default: SupportedLanguage
