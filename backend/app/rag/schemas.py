from pydantic import BaseModel, Field


class RetrievalCitation(BaseModel):
    chunk_id: str
    document_id: str
    book_id: str
    book_name: str
    chapter_name: str | None = None
    section_name: str | None = None
    page_number: int | None = None
    score: float
    content: str


class RetrievalContext(BaseModel):
    query: str
    evidence_found: bool
    citations: list[RetrievalCitation] = Field(default_factory=list)
    context_text: str = ""
