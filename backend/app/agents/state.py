from dataclasses import dataclass, field


@dataclass(slots=True)
class AgentState:
    question: str
    language: str = "en"
    normalized_question: str = ""
    intent: str = "unknown"
    subject: str | None = None
    class_level: int | None = None
    rewritten_query: str = ""
    retrieval_attempts: int = 0
    max_retrieval_attempts: int = 2
    evidence_found: bool = False
    evidence_score: float = 0.0
    answer: str = ""
    citations: list = field(default_factory=list)
    stop_reason: str | None = None
