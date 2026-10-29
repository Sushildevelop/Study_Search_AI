"""Bounded RAG flow for one student question.

1. Analyze (one JSON call): language, intent, a standalone question (resolves follow-ups from history) and a
   search query.
2. Retrieve up to ``rag_max_iterations`` times, grading the evidence each time; retries search with the other
   phrasing and a wider candidate pool. Retrieval never filters by language, so cross-lingual works.
3. Generate once, from the best evidence, answering the student's *original* question.
4. Abstain (localized, no LLM call) when nothing relevant was found.

LLM calls per question: 1 analysis + 1–``rag_max_iterations`` grades + at most 1 generation.
"""

from collections.abc import Awaitable, Callable
import time

from app.agents.llm import AgentLLM
from app.agents.state import AgentState
from app.core.config import settings
from app.core.language import normalize_language
from app.rag.generator import GroundedAnswerGenerator, abstention
from app.rag.retrieval import RetrievalFilters, resolve_subjects
from app.rag.service import RAGService, RetrievalResult


# Progress callback: ("stage", {"stage": ...}) for each real step, ("token", {"text": ...}) while writing.
EventCallback = Callable[[str, dict], Awaitable[None]]


async def _ignore(event: str, data: dict) -> None:
    return None


def _ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)


class AgenticRAGOrchestrator:
    def __init__(
        self,
        llm: AgentLLM | None = None,
        rag: RAGService | None = None,
        generator: GroundedAnswerGenerator | None = None,
        max_iterations: int | None = None,
    ):
        self.llm = llm or AgentLLM()
        self.rag = rag or RAGService()
        self.generator = generator or GroundedAnswerGenerator()
        self.max_iterations = max(1, min(max_iterations or settings.rag_max_iterations, 5))

    async def run(
        self,
        question: str,
        *,
        history: list[dict[str, str]] | None = None,
        class_level: int | None = None,
        subject: str | None = None,
        language: str | None = None,
        book_id: str | None = None,
        chapter_id: str | None = None,
        on_event: EventCallback | None = None,
    ) -> AgentState:
        emit = on_event or _ignore
        started = time.perf_counter()
        token_baseline = (self.llm.prompt_tokens, self.llm.completion_tokens)
        state = AgentState(question=question, class_level=class_level, subject=subject, max_retrieval_attempts=self.max_iterations)
        timings: dict[str, int] = {}
        attempts: list[dict] = []
        state.diagnostics = {"timings_ms": timings, "attempts": attempts, "model": settings.openai_chat_model,
                             "embedding_model": settings.openai_embedding_model}

        step = time.perf_counter()
        await emit("stage", {"stage": "understanding"})
        analysis = await self.llm.analyze(question, history)
        timings["analyze"] = _ms(step)
        requested = normalize_language(language).value if language else "auto"
        # An explicit choice wins; "auto" follows the detected language of the question.
        state.language = analysis.language if requested == "auto" else requested
        state.intent = analysis.intent
        state.standalone_question = analysis.standalone_question
        state.search_query = analysis.search_query
        state.diagnostics["analysis_from_model"] = analysis.from_model

        filters = RetrievalFilters(class_level=class_level, subjects=await resolve_subjects(subject), book_id=book_id, chapter_id=chapter_id)
        # The keyword-style query first, then the natural-language phrasing for the retry.
        queries = list(dict.fromkeys(q for q in (analysis.search_query, analysis.standalone_question, question) if q))

        best: RetrievalResult | None = None
        state.stop_reason = "insufficient_evidence"
        for attempt in range(self.max_iterations):
            state.retrieval_attempts = attempt + 1
            query = queries[min(attempt, len(queries) - 1)]
            await emit("stage", {"stage": "searching", "attempt": attempt + 1})
            result = await self.rag.retrieve(query, filters, attempt=attempt)
            record = {
                "query": query,
                "embed_ms": result.embed_ms, "search_ms": result.search_ms, "context_ms": result.context_ms,
                "candidates": [
                    {"chunk_id": c.chunk_id, "fused": round(c.fused_score, 5), "dense": c.dense_score, "lexical_rank": c.lexical_rank}
                    for c in result.candidates
                ],
                "passages": [c.chunk_id for c in result.context.citations],
            }
            attempts.append(record)
            if not result.context.evidence_found:
                continue
            step = time.perf_counter()
            await emit("stage", {"stage": "checking", "passages": len(result.context.citations)})
            grade = await self.llm.grade_evidence(state.standalone_question, result.context.context_text)
            record.update(grade_ms=_ms(step), sufficient=grade.sufficient, score=grade.score)
            if best is None or grade.score > state.evidence_score:
                best, state.evidence_score = result, grade.score
            if grade.sufficient and grade.score >= settings.rag_grounding_threshold:
                state.stop_reason = "grounding_verified"
                break
            state.stop_reason = "grounding_failed"

        if best is None:
            state.answer = abstention(state.language)
            timings["total"] = _ms(started)
            self._record_usage(state, token_baseline)
            return state

        state.evidence_found = True
        step = time.perf_counter()
        await emit("stage", {"stage": "writing", "passages": len(best.context.citations)})

        async def forward(text: str) -> None:
            await emit("token", {"text": text})

        generated = await self.generator.generate(
            question, best.context, state.language, history=history, standalone_question=state.standalone_question,
            on_token=forward if on_event else None
        )
        timings["generate"] = _ms(step)
        state.answer = generated.text
        by_index = {citation.index: citation for citation in best.context.citations}
        state.citations = [by_index[number] for number in generated.cited if number in by_index]
        if generated.insufficient:
            state.stop_reason = "model_abstained"
        state.grounded = state.stop_reason == "grounding_verified" and bool(state.citations)
        state.diagnostics["generation"] = {
            "cited": generated.cited, "abstained": generated.insufficient,
            "prompt_tokens": generated.prompt_tokens, "completion_tokens": generated.completion_tokens,
        }
        timings["total"] = _ms(started)
        self._record_usage(state, token_baseline)
        return state

    def _record_usage(self, state: AgentState, baseline: tuple[int, int]) -> None:
        generation = state.diagnostics.get("generation", {})
        state.diagnostics["tokens"] = {
            "prompt": self.llm.prompt_tokens - baseline[0] + generation.get("prompt_tokens", 0),
            "completion": self.llm.completion_tokens - baseline[1] + generation.get("completion_tokens", 0),
        }
        state.diagnostics["stop_reason"] = state.stop_reason
