"""Context selection: turns ranked child matches into the numbered evidence the model answers from."""

from collections.abc import Iterable
import re

from beanie import PydanticObjectId

from app.core.config import settings
from app.models.ncert import NCERTChunk, NCERTContentStatus
from app.rag.retrieval import Candidate
from app.rag.schemas import RetrievalCitation, RetrievalContext

# Passages sharing at least this share of word 3-grams are near-duplicates (e.g. repeated activity boxes).
_NEAR_DUPLICATE = 0.8
_WORD = re.compile(r"\w+", re.UNICODE)


def estimate_tokens(text: str) -> int:
    """Tokenizer-free upper-bound estimate: Devanagari costs more tokens per character than English."""
    devanagari = sum(1 for char in text if "\u0900" <= char <= "\u097f")
    return (len(text) - devanagari) // 4 + devanagari // 2 + 1


def _shingles(text: str) -> set[tuple[str, ...]]:
    words = _WORD.findall(text.lower())
    return {tuple(words[i:i + 3]) for i in range(max(1, len(words) - 2))}


def _near_duplicate(shingles: set, selected: Iterable[set]) -> bool:
    for other in selected:
        if shingles and other and len(shingles & other) / min(len(shingles), len(other)) >= _NEAR_DUPLICATE:
            return True
    return False


async def _active_parents(candidates: list[Candidate]) -> dict[str, NCERTChunk]:
    ids = {c.parent_chunk_id for c in candidates if c.parent_chunk_id and PydanticObjectId.is_valid(c.parent_chunk_id)}
    if not ids:
        return {}
    parents = await NCERTChunk.find(
        {"_id": {"$in": [PydanticObjectId(value) for value in ids]}, "status": NCERTContentStatus.ACTIVE.value}
    ).to_list()
    return {str(parent.id): parent for parent in parents}


def format_location(citation: RetrievalCitation) -> str:
    parts = [citation.book_name or "NCERT"]
    if citation.chapter_name:
        parts.append(citation.chapter_name)
    if citation.section_name and citation.section_name != citation.chapter_name:
        parts.append(citation.section_name)
    if citation.page_number:
        end = citation.page_end
        parts.append(f"p. {citation.page_number}" + (f"-{end}" if end and end != citation.page_number else ""))
    return ", ".join(parts)


async def build_context(
    query: str,
    candidates: list[Candidate],
    *,
    max_passages: int | None = None,
    token_budget: int | None = None,
) -> RetrievalContext:
    """Expand matches to parent passages, drop duplicates, keep relevance order, respect the token budget."""
    max_passages = max_passages or settings.rag_max_context_chunks
    token_budget = token_budget or settings.rag_context_token_budget
    parents = await _active_parents(candidates)

    citations: list[RetrievalCitation] = []
    used_passages: set[str] = set()
    selected_shingles: list[set] = []
    tokens = 0
    for candidate in candidates:
        parent = parents.get(candidate.parent_chunk_id or "")
        # Several children of one parent are one passage; the best-ranked child decides its position.
        passage_key = str(parent.id) if parent else candidate.chunk_id
        if passage_key in used_passages:
            continue
        content = parent.content if parent else candidate.content
        if not content.strip():
            continue
        shingles = _shingles(content)
        if _near_duplicate(shingles, selected_shingles):
            continue
        cost = estimate_tokens(content)
        if citations and tokens + cost > token_budget:
            continue
        used_passages.add(passage_key)
        selected_shingles.append(shingles)
        tokens += cost
        citations.append(
            RetrievalCitation(
                index=len(citations) + 1,
                chunk_id=candidate.chunk_id,
                document_id=candidate.document_id,
                book_id=candidate.book_id,
                book_name=candidate.book_name,
                chapter_name=candidate.chapter_name,
                section_name=candidate.section_name,
                page_number=parent.page_number if parent else candidate.page_number,
                page_end=(parent.page_end if parent else candidate.page_end),
                score=round(candidate.fused_score, 6),
                content=content,
            )
        )
        if len(citations) >= max_passages:
            break

    context_text = "\n\n".join(
        f"[{citation.index}] ({format_location(citation)})\n{citation.content}" for citation in citations
    )
    return RetrievalContext(query=query, evidence_found=bool(citations), citations=citations, context_text=context_text)
