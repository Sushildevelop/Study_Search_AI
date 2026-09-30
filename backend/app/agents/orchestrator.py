from app.agents.llm import AgentLLM
from app.agents.state import AgentState
from app.core.language import normalize_language
from app.rag.service import RAGService


class AgenticRAGOrchestrator:
    def __init__(
        self,
        llm: AgentLLM | None = None,
        rag: RAGService | None = None,
        max_iterations: int = 2,
    ):
        self.llm = llm or AgentLLM()
        self.rag = rag or RAGService()
        self.max_iterations = max(1, min(max_iterations, 3))

    async def run(
        self,
        question: str,
        *,
        class_level: int | None = None,
        subject: str | None = None,
        language: str | None = None,
        book_id: str | None = None,
        chapter_id: str | None = None,
    ):
        requested_language = normalize_language(language)
        auto_language = not language or requested_language.value == "auto"
        state = AgentState(
            question=question,
            class_level=class_level,
            subject=subject,
            language=requested_language.value,
            max_retrieval_attempts=self.max_iterations,
        )

        classification = await self.llm.classify(question)
        detected_language = normalize_language(classification.get("language"))
        state.language = detected_language.value if auto_language else requested_language.value
        state.intent = classification.get("intent", "unknown")
        state.normalized_question = classification.get("normalized_question", question)

        state.rewritten_query = await self.llm.rewrite(state.normalized_question)
        query = state.rewritten_query or state.normalized_question

        retrieval_language = state.language if state.language in {"en", "hi"} else None
        for attempt in range(state.max_retrieval_attempts):
            state.retrieval_attempts = attempt + 1
            result = await self.rag.answer(
                query,
                class_level=class_level,
                subject=subject,
                language=retrieval_language,
                book_id=book_id,
                chapter_id=chapter_id,
                limit=8 + attempt * 4,
                score_threshold=max(0.25, 0.35 - attempt * 0.05),
            )
            state.evidence_found = result.grounded
            state.citations = result.citations
            state.answer = result.answer
            if result.grounded:
                grade = await self.llm.grade_evidence(query, "\n\n".join(c.content for c in result.citations))
                state.evidence_score = float(grade.get("score", 0.0) or 0.0)
                if bool(grade.get("sufficient", False)) and state.evidence_score >= 0.6:
                    state.stop_reason = "grounding_verified"
                    break
                state.stop_reason = "grounding_failed"
            else:
                state.stop_reason = "insufficient_evidence"

        return state
