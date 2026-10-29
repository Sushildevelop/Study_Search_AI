"""Retrieval for one query: embed → hybrid search → context selection. No answer generation here."""

from dataclasses import dataclass, field
import time

from app.core.config import settings
from app.embeddings.service import EmbeddingService
from app.rag.context import build_context
from app.rag.retrieval import Candidate, RetrievalFilters, hybrid_search
from app.rag.schemas import RetrievalContext


@dataclass(slots=True)
class RetrievalResult:
    context: RetrievalContext
    candidates: list[Candidate] = field(default_factory=list)
    embed_ms: int = 0
    search_ms: int = 0
    context_ms: int = 0


class RAGService:
    def __init__(self, embedding_service: EmbeddingService | None = None) -> None:
        self.embedding_service = embedding_service or EmbeddingService()
        self._vectors: dict[str, list[float]] = {}

    async def retrieve(self, query: str, filters: RetrievalFilters, *, attempt: int = 0) -> RetrievalResult:
        """Each retry widens the dense candidate pool and relaxes the similarity floor a little."""
        started = time.perf_counter()
        vector = self._vectors.get(query)
        if vector is None:
            vector = self._vectors[query] = await self.embedding_service.embed_query(query)
        embedded = time.perf_counter()
        candidates = await hybrid_search(
            query,
            vector,
            filters,
            dense_limit=settings.rag_dense_candidates * (attempt + 1),
            score_threshold=max(0.0, settings.rag_score_threshold - 0.05 * attempt),
            top_k=settings.rag_top_k + 4 * attempt,
        )
        searched = time.perf_counter()
        context = await build_context(query, candidates)
        done = time.perf_counter()
        return RetrievalResult(
            context=context,
            candidates=candidates,
            embed_ms=int((embedded - started) * 1000),
            search_ms=int((searched - embedded) * 1000),
            context_ms=int((done - searched) * 1000),
        )
