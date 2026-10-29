from beanie import PydanticObjectId, init_beanie
from mongomock_motor import AsyncMongoMockClient
import pytest

from app.core.database import DOCUMENT_MODELS
from app.models.ncert import ChunkType, NCERTBook, NCERTChunk, NCERTContentStatus
from app.rag.context import build_context, estimate_tokens
from app.rag.retrieval import Candidate, RetrievalFilters, _qdrant_filter, reciprocal_rank_fusion, resolve_subjects


def _candidate(chunk_id: str, parent: str | None = None, content: str = "text", **scores) -> Candidate:
    return Candidate(
        chunk_id=chunk_id, document_id="doc", book_id="book", parent_chunk_id=parent, content=content,
        book_name="Science", chapter_name="Chapter 1", section_name=None, page_number=3, page_end=4, sequence=0, **scores,
    )


def test_rrf_rewards_agreement_between_retrievers():
    dense = [_candidate("a", dense_score=0.9), _candidate("b", dense_score=0.8), _candidate("c", dense_score=0.7)]
    lexical = [_candidate("c", lexical_score=5.0), _candidate("d", lexical_score=4.0)]
    fused = reciprocal_rank_fusion(dense, lexical, k=60)
    assert [c.chunk_id for c in fused][0] == "c"  # found by both
    merged = next(c for c in fused if c.chunk_id == "c")
    assert merged.dense_score == 0.7 and merged.lexical_score == 5.0
    assert {c.chunk_id for c in fused} == {"a", "b", "c", "d"}


def test_qdrant_filter_searches_only_active_children_and_never_filters_language():
    query = _qdrant_filter(RetrievalFilters(class_level=10, subjects=["Science"], book_id="b1"))
    must_keys = {condition.key for condition in query.must}
    assert must_keys == {"status", "class_level", "subject", "book_id"}
    assert "language" not in must_keys
    assert query.must_not[0].key == "chunk_type" and query.must_not[0].match.value == "parent"


@pytest.fixture
async def db():
    client = AsyncMongoMockClient()
    await init_beanie(database=client["rag"], document_models=DOCUMENT_MODELS)
    return client


def _chunk(content: str, status=NCERTContentStatus.ACTIVE, **extra) -> NCERTChunk:
    return NCERTChunk(
        chunk_id=f"id-{content[:12]}", book_id=PydanticObjectId(), document_id=PydanticObjectId(), chunk_type=ChunkType.PARENT,
        content=content, sequence=0, page_number=5, page_end=6, class_level=10, subject="Science", language="en",
        book_name="Science", content_hash="h", document_version="1", status=status, **extra,
    )


async def test_subject_matching_is_case_insensitive(db):
    await NCERTBook(name="Sci", code="s10", class_level=10, subject="Science", language="en", version="1").insert()
    assert await resolve_subjects("science") == ["Science"]
    assert await resolve_subjects("History") == ["History"]  # unknown stays as typed, so nothing matches
    assert await resolve_subjects(None) == []


async def test_context_expands_to_parents_once_and_skips_hidden_or_duplicate_passages(db):
    parent = await _chunk("Photosynthesis converts light energy into chemical energy in green plants.").insert()
    hidden = await _chunk("Retired edition text about photosynthesis.", status=NCERTContentStatus.INACTIVE).insert()
    candidates = [
        _candidate("child-1", parent=str(parent.id), fused_score=0.03),
        _candidate("child-2", parent=str(parent.id), fused_score=0.02),  # same parent: one passage
        _candidate("child-3", parent=str(hidden.id), content="child text of hidden parent", fused_score=0.01),
        _candidate("child-4", content="Photosynthesis converts light energy into chemical energy in green plants.", fused_score=0.005),
    ]
    context = await build_context("q", candidates, max_passages=8, token_budget=3000)
    contents = [c.content for c in context.citations]
    assert contents[0].startswith("Photosynthesis converts")
    assert contents.count(contents[0]) == 1  # near-duplicate child-4 dropped
    assert "Retired edition" not in " ".join(contents)  # inactive parent never used
    assert [c.index for c in context.citations] == list(range(1, len(context.citations) + 1))
    assert context.citations[0].page_number == 5 and "[1] (Science, Chapter 1, p. 5-6)" in context.context_text


async def test_context_respects_passage_and_token_budgets(db):
    long_text = "word " * 400
    candidates = [_candidate(f"c{i}", content=f"{i} {long_text}", fused_score=1 / (i + 1)) for i in range(5)]
    assert len((await build_context("q", candidates, max_passages=2, token_budget=100_000)).citations) == 2
    budget = estimate_tokens(candidates[0].content) + 10
    assert len((await build_context("q", candidates, max_passages=8, token_budget=budget)).citations) == 1


def test_token_estimate_charges_more_for_devanagari():
    assert estimate_tokens("प्रकाश संश्लेषण") > estimate_tokens("photosynthes")
