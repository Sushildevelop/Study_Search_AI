from dataclasses import dataclass, field

from app.rag.schemas import RetrievalCitation


@dataclass(slots=True)
class AgentState:
    question: str
    language: str = "en"
    intent: str = "unknown"
    standalone_question: str = ""
    search_query: str = ""
    class_level: int | None = None
    subject: str | None = None
    retrieval_attempts: int = 0
    max_retrieval_attempts: int = 2
    evidence_found: bool = False
    evidence_score: float = 0.0
    # True only when the evidence was graded sufficient AND the answer cites at least one valid passage.
    grounded: bool = False
    answer: str = ""
    # Only the passages the answer actually cites, numbered as in the answer text.
    citations: list[RetrievalCitation] = field(default_factory=list)
    stop_reason: str | None = None
    # Internal diagnostics (ids, scores, timings, token usage); stored, never returned to students.
    diagnostics: dict = field(default_factory=dict)
