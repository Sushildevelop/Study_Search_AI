from pydantic import BaseModel, Field


class RetrievalCitation(BaseModel):
    """One evidence passage as numbered in the prompt ([index]) and shown to the student."""

    index: int = 0
    chunk_id: str
    document_id: str
    book_id: str
    book_name: str
    chapter_name: str | None = None
    section_name: str | None = None
    page_number: int | None = None
    page_end: int | None = None
    # Fused retrieval score (Reciprocal Rank Fusion); only comparable within one query.
    score: float
    content: str


class RetrievalContext(BaseModel):
    query: str
    evidence_found: bool
    citations: list[RetrievalCitation] = Field(default_factory=list)
    context_text: str = ""
