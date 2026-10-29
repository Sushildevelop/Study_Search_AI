from datetime import datetime
from enum import Enum

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import ASCENDING, TEXT, IndexModel

from app.core.clock import utc_now


class NCERTContentStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    ARCHIVED = "archived"


class IngestionStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ChunkType(str, Enum):
    PARENT = "parent"
    CHILD = "child"


class NCERTBook(Document):
    name: str
    code: str
    class_level: int = Field(ge=1, le=12)
    subject: str
    language: str
    edition: str | None = None
    publication_year: int | None = None
    source_name: str = "NCERT"
    source_url: str | None = None
    description: str | None = None
    version: str
    status: NCERTContentStatus = NCERTContentStatus.ACTIVE
    is_current_version: bool = True
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ncert_books"
        indexes = [
            "code",
            "class_level",
            "subject",
            "language",
            "status",
            "is_current_version",
            # A book code exists once per version.
            IndexModel([("code", ASCENDING), ("version", ASCENDING)], unique=True),
        ]


class NCERTChapter(Document):
    book_id: PydanticObjectId
    chapter_number: int = Field(ge=1)
    name: str
    slug: str
    sequence: int = Field(ge=0)
    status: NCERTContentStatus = NCERTContentStatus.ACTIVE
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ncert_chapters"
        indexes = ["book_id", "slug", "sequence", "status"]


class NCERTSection(Document):
    book_id: PydanticObjectId
    chapter_id: PydanticObjectId
    name: str
    slug: str
    sequence: int = Field(ge=0)
    heading_level: int = Field(default=1, ge=1, le=6)
    status: NCERTContentStatus = NCERTContentStatus.ACTIVE
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ncert_sections"
        indexes = ["book_id", "chapter_id", "slug", "sequence", "status"]


class NCERTDocument(Document):
    book_id: PydanticObjectId
    chapter_id: PydanticObjectId | None = None
    section_id: PydanticObjectId | None = None
    filename: str
    source_path: str
    mime_type: str
    content_hash: str
    document_version: str
    page_count: int = Field(default=0, ge=0)
    # Searchable (child) chunks in Qdrant after the last successful ingestion.
    chunk_count: int = Field(default=0, ge=0)
    parser_version: str | None = None
    chunking_version: str | None = None
    embedding_model: str | None = None
    indexed_at: datetime | None = None
    ingestion_status: IngestionStatus = IngestionStatus.PENDING
    status: NCERTContentStatus = NCERTContentStatus.ACTIVE
    uploaded_by: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ncert_documents"
        indexes = [
            "book_id",
            "chapter_id",
            "section_id",
            "content_hash",
            # Duplicate-upload check: the same file for the same book.
            [("book_id", 1), ("content_hash", 1)],
            "document_version",
            "ingestion_status",
            "status",
        ]


class NCERTChunk(Document):
    # Stable id derived from the document id and position; also the source of the Qdrant point id.
    chunk_id: str
    book_id: PydanticObjectId
    chapter_id: PydanticObjectId | None = None
    section_id: PydanticObjectId | None = None
    document_id: PydanticObjectId
    parent_chunk_id: PydanticObjectId | None = None
    chunk_type: ChunkType
    content: str
    normalized_content: str | None = None
    sequence: int = Field(ge=0)
    # First and last page the chunk was taken from (page_end is None on chunks from before chunking v2).
    page_number: int | None = Field(default=None, ge=1)
    page_end: int | None = Field(default=None, ge=1)
    heading_path: list[str] = Field(default_factory=list)
    class_level: int = Field(ge=1, le=12)
    subject: str
    language: str
    book_name: str
    chapter_name: str | None = None
    section_name: str | None = None
    content_hash: str
    token_count: int = Field(default=0, ge=0)
    embedding_model: str | None = None
    chunking_version: str | None = None
    document_version: str
    # Chunks are written INACTIVE and only made ACTIVE once their vectors are verified in Qdrant.
    status: NCERTContentStatus = NCERTContentStatus.ACTIVE
    metadata: dict = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ncert_chunks"
        indexes = [
            "chunk_id",
            "book_id",
            "chapter_id",
            "section_id",
            "document_id",
            "parent_chunk_id",
            "class_level",
            "subject",
            "language",
            "content_hash",
            "document_version",
            "status",
            [("book_id", 1), ("sequence", 1)],
            [("document_id", 1), ("chunk_type", 1), ("sequence", 1)],
            # Lexical half of hybrid retrieval. "none" = no stemming or stop words, so Hindi and English
            # technical terms are matched as written.
            IndexModel([("content", TEXT)], name="content_text", default_language="none"),
        ]


class IngestionJob(Document):
    book_id: PydanticObjectId
    document_id: PydanticObjectId | None = None
    status: IngestionStatus = IngestionStatus.PENDING
    progress_percent: int = Field(default=0, ge=0, le=100)
    pages_processed: int = Field(default=0, ge=0)
    chunks_created: int = Field(default=0, ge=0)
    chunks_embedded: int = Field(default=0, ge=0)
    # How many times a worker has claimed the job.
    attempts: int = Field(default=0, ge=0)
    error_message: str | None = None
    requested_by: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "ingestion_jobs"
        indexes = ["book_id", "document_id", "status", "created_at", [("status", 1), ("updated_at", 1)]]
