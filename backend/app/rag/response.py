from pydantic import BaseModel, Field
from app.rag.schemas import RetrievalCitation


class RAGResponse(BaseModel):
    answer: str
    grounded: bool
    citations: list[RetrievalCitation] = Field(default_factory=list)
