"""Hybrid retrieval over NCERT chunks: dense vectors (Qdrant) + lexical matches (MongoDB text index), fused
with Reciprocal Rank Fusion.

Only child chunks are searched; context selection later expands a match to its parent passage. Every search
is restricted to ACTIVE content (see ``app.ingestion.visibility``).

Language is deliberately *not* a filter: OpenAI embeddings are multilingual, so a Hindi question can match
an English-medium textbook and vice versa. Filtering by the question's language used to return nothing for
exactly those questions.
"""

from dataclasses import dataclass, field
import logging
import re

from beanie import PydanticObjectId
from qdrant_client import models

from app.core.config import settings
from app.core.qdrant import connect_qdrant
from app.models.ncert import ChunkType, NCERTBook, NCERTChunk, NCERTContentStatus

logger = logging.getLogger(__name__)

# MongoDB $text treats '"' as phrase markers and a leading '-' as negation; user text must not steer that.
_TEXT_OPERATORS = re.compile(r'["\-]')
_MAX_LEXICAL_QUERY_CHARS = 500


@dataclass(slots=True)
class RetrievalFilters:
    class_level: int | None = None
    # Exact stored subject values (see ``resolve_subjects``); empty means "any subject".
    subjects: list[str] = field(default_factory=list)
    book_id: str | None = None
    chapter_id: str | None = None


@dataclass(slots=True)
class Candidate:
    """One searchable child chunk, whichever retriever found it."""

    chunk_id: str
    document_id: str
    book_id: str
    parent_chunk_id: str | None
    content: str
    book_name: str
    chapter_name: str | None
    section_name: str | None
    page_number: int | None
    page_end: int | None
    sequence: int
    dense_score: float | None = None
    dense_rank: int | None = None
    lexical_score: float | None = None
    lexical_rank: int | None = None
    fused_score: float = 0.0


async def resolve_subjects(subject: str | None) -> list[str]:
    """Map a free-text subject ("science") to the exact values stored on books ("Science")."""
    if not subject or not subject.strip():
        return []
    pattern = {"$regex": f"^{re.escape(subject.strip())}$", "$options": "i"}
    stored = await NCERTBook.get_motor_collection().distinct("subject", {"subject": pattern})
    # Unknown subject: keep the original so the search correctly returns nothing rather than everything.
    return stored or [subject.strip()]


def _qdrant_filter(filters: RetrievalFilters) -> models.Filter:
    must: list[models.Condition] = [
        models.FieldCondition(key="status", match=models.MatchValue(value=NCERTContentStatus.ACTIVE.value))
    ]
    if filters.class_level is not None:
        must.append(models.FieldCondition(key="class_level", match=models.MatchValue(value=filters.class_level)))
    if filters.subjects:
        must.append(models.FieldCondition(key="subject", match=models.MatchAny(any=filters.subjects)))
    for key, value in (("book_id", filters.book_id), ("chapter_id", filters.chapter_id)):
        if value:
            must.append(models.FieldCondition(key=key, match=models.MatchValue(value=value)))
    # Collections built before chunking v2 also hold parent vectors; never search those.
    must_not = [models.FieldCondition(key="chunk_type", match=models.MatchValue(value=ChunkType.PARENT.value))]
    return models.Filter(must=must, must_not=must_not)


def _from_payload(payload: dict, fallback_id: str) -> Candidate:
    return Candidate(
        chunk_id=str(payload.get("chunk_id") or fallback_id),
        document_id=str(payload.get("document_id") or ""),
        book_id=str(payload.get("book_id") or ""),
        parent_chunk_id=payload.get("parent_chunk_id"),
        content=str(payload.get("content") or ""),
        book_name=str(payload.get("book_name") or ""),
        chapter_name=payload.get("chapter_name"),
        section_name=payload.get("section_name"),
        page_number=payload.get("page_number"),
        page_end=payload.get("page_end"),
        sequence=int(payload.get("sequence") or 0),
    )


async def dense_search(vector: list[float], filters: RetrievalFilters, *, limit: int, score_threshold: float) -> list[Candidate]:
    client = await connect_qdrant()
    if not await client.collection_exists(settings.qdrant_collection):
        return []
    result = await client.query_points(
        collection_name=settings.qdrant_collection,
        query=vector,
        query_filter=_qdrant_filter(filters),
        limit=limit,
        score_threshold=score_threshold,
        with_payload=True,
    )
    candidates = []
    for rank, point in enumerate(result.points, start=1):
        candidate = _from_payload(point.payload or {}, str(point.id))
        candidate.dense_score, candidate.dense_rank = float(point.score), rank
        candidates.append(candidate)
    return candidates


def _mongo_filter(filters: RetrievalFilters) -> dict:
    query: dict = {"status": NCERTContentStatus.ACTIVE.value, "chunk_type": ChunkType.CHILD.value}
    if filters.class_level is not None:
        query["class_level"] = filters.class_level
    if filters.subjects:
        query["subject"] = {"$in": filters.subjects}
    if filters.book_id and PydanticObjectId.is_valid(filters.book_id):
        query["book_id"] = PydanticObjectId(filters.book_id)
    if filters.chapter_id and PydanticObjectId.is_valid(filters.chapter_id):
        query["chapter_id"] = PydanticObjectId(filters.chapter_id)
    return query


async def lexical_search(query: str, filters: RetrievalFilters, *, limit: int) -> list[Candidate]:
    """Exact-term matches from the MongoDB text index (no stemming, so Hindi and English work alike)."""
    text = _TEXT_OPERATORS.sub(" ", query)[:_MAX_LEXICAL_QUERY_CHARS].strip()
    if not text or limit <= 0:
        return []
    cursor = (
        NCERTChunk.get_motor_collection()
        .find({**_mongo_filter(filters), "$text": {"$search": text}}, {"score": {"$meta": "textScore"}})
        .sort([("score", {"$meta": "textScore"})])
        .limit(limit)
    )
    candidates = []
    rank = 0
    async for raw in cursor:
        rank += 1
        candidate = Candidate(
            chunk_id=raw["chunk_id"],
            document_id=str(raw["document_id"]),
            book_id=str(raw["book_id"]),
            parent_chunk_id=str(raw["parent_chunk_id"]) if raw.get("parent_chunk_id") else None,
            content=raw.get("content", ""),
            book_name=raw.get("book_name", ""),
            chapter_name=raw.get("chapter_name"),
            section_name=raw.get("section_name"),
            page_number=raw.get("page_number"),
            page_end=raw.get("page_end"),
            sequence=raw.get("sequence", 0),
            lexical_score=float(raw.get("score", 0.0)),
            lexical_rank=rank,
        )
        candidates.append(candidate)
    return candidates


def reciprocal_rank_fusion(*rankings: list[Candidate], k: int) -> list[Candidate]:
    """Merge ranked lists by chunk id: score = sum of 1 / (k + rank). Robust to the retrievers' incomparable
    score scales, which is why it is used instead of adding similarity and text scores."""
    merged: dict[str, Candidate] = {}
    for ranking in rankings:
        for rank, candidate in enumerate(ranking, start=1):
            existing = merged.get(candidate.chunk_id)
            if existing is None:
                existing = merged[candidate.chunk_id] = candidate
            else:
                existing.dense_score = existing.dense_score if existing.dense_score is not None else candidate.dense_score
                existing.dense_rank = existing.dense_rank or candidate.dense_rank
                existing.lexical_score = existing.lexical_score if existing.lexical_score is not None else candidate.lexical_score
                existing.lexical_rank = existing.lexical_rank or candidate.lexical_rank
            existing.fused_score += 1.0 / (k + rank)
    return sorted(merged.values(), key=lambda item: item.fused_score, reverse=True)


async def hybrid_search(
    query: str,
    vector: list[float],
    filters: RetrievalFilters,
    *,
    dense_limit: int | None = None,
    lexical_limit: int | None = None,
    score_threshold: float | None = None,
    top_k: int | None = None,
) -> list[Candidate]:
    dense = await dense_search(
        vector, filters,
        limit=dense_limit or settings.rag_dense_candidates,
        score_threshold=settings.rag_score_threshold if score_threshold is None else score_threshold,
    )
    lexical: list[Candidate] = []
    lexical_k = settings.rag_lexical_candidates if lexical_limit is None else lexical_limit
    if lexical_k:
        try:
            lexical = await lexical_search(query, filters, limit=lexical_k)
        except Exception:
            # Lexical search is an enhancement; a missing text index must not take answers down.
            logger.warning("Lexical search failed; continuing with dense results only", exc_info=True)
    return reciprocal_rank_fusion(dense, lexical, k=settings.rag_rrf_k)[: top_k or settings.rag_top_k]
