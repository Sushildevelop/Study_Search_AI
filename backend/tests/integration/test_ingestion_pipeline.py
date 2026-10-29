"""Ingestion consistency: claim, hidden writes, verification, publication, cancellation, recovery."""

from datetime import timedelta

from beanie import init_beanie
from mongomock_motor import AsyncMongoMockClient
import pytest

from app.core.clock import utc_now
from app.core.database import DOCUMENT_MODELS
from app.embeddings.service import EmbeddingService
from app.ingestion import processor
from app.ingestion.chunking import ChunkingConfig, semantic_hierarchical_chunk
from app.ingestion.pdf_extractor import ExtractedPage
from app.ingestion.pipeline import PreparedDocument
from app.ingestion.structure import detect_blocks
from app.ingestion.visibility import apply_book_visibility
from app.models.ncert import ChunkType, IngestionJob, IngestionStatus, NCERTBook, NCERTChunk, NCERTContentStatus, NCERTDocument

TEXT = "1.1 Light\n" + " ".join(f"Light fact number {i} is explained in this sentence." for i in range(40))


class FakeIndex:
    """In-memory stand-in for QdrantIndex with the same operations."""

    def __init__(self, drop_points: int = 0):
        self.points: dict[str, dict] = {}
        self.drop_points = drop_points

    async def ensure_collection(self, vector_size: int) -> None:
        self.size = vector_size

    async def upsert_chunks(self, points) -> None:
        for point in points[self.drop_points:]:
            self.points[point.id] = point.payload

    async def delete_document_chunks(self, document_id: str) -> None:
        self.points = {pid: p for pid, p in self.points.items() if p["document_id"] != document_id}

    async def count_document_chunks(self, document_id: str) -> int:
        return sum(1 for p in self.points.values() if p["document_id"] == document_id)

    async def set_status(self, status: str, *, document_ids: list[str]) -> None:
        for payload in self.points.values():
            if payload["document_id"] in document_ids:
                payload["status"] = status


class FakeProvider:
    async def embed_documents(self, texts):
        return [[float(len(text) % 7), 1.0, 0.5] for text in texts]


@pytest.fixture
async def setup(monkeypatch):
    client = AsyncMongoMockClient()
    await init_beanie(database=client["ingest"], document_models=DOCUMENT_MODELS)
    prepared = PreparedDocument(
        content_hash="hash", page_count=1,
        chunks=semantic_hierarchical_chunk(detect_blocks([ExtractedPage(1, TEXT)]), ChunkingConfig(120, 40, 8)),
    )
    monkeypatch.setattr(processor, "prepare_document", lambda content: prepared)
    monkeypatch.setattr(processor, "_read_file", lambda path: b"%PDF")
    queued: list[str] = []

    async def enqueue(job_id):
        queued.append(job_id)

    monkeypatch.setattr(processor, "enqueue_ingestion_job", enqueue)
    book = await NCERTBook(name="Physics", code="phy10", class_level=10, subject="Science", language="en", version="1").insert()
    document = await NCERTDocument(book_id=book.id, filename="light.pdf", source_path="/tmp/light.pdf", mime_type="application/pdf",
                                   content_hash="hash", document_version="1").insert()
    job = await IngestionJob(book_id=book.id, document_id=document.id).insert()
    children = sum(1 for chunk in prepared.chunks if chunk.chunk_type == "child")
    return {"book": book, "document": document, "job": job, "children": children, "queued": queued}


def _embeddings() -> EmbeddingService:
    return EmbeddingService(provider=FakeProvider())


async def test_successful_ingestion_indexes_children_only_then_publishes(setup):
    index = FakeIndex()
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())

    job = await IngestionJob.get(setup["job"].id)
    document = await NCERTDocument.get(setup["document"].id)
    assert job.status == IngestionStatus.COMPLETED and job.attempts == 1 and job.progress_percent == 100
    assert document.ingestion_status == IngestionStatus.COMPLETED
    assert document.chunk_count == setup["children"] and document.chunking_version and document.embedding_model
    assert len(index.points) == setup["children"]
    assert all(p["chunk_type"] == "child" and p["status"] == "active" for p in index.points.values())
    chunks = await NCERTChunk.find(NCERTChunk.document_id == document.id).to_list()
    assert chunks and all(c.status == NCERTContentStatus.ACTIVE for c in chunks)
    assert all(c.parent_chunk_id for c in chunks if c.chunk_type == ChunkType.CHILD)


async def test_a_job_is_processed_by_only_one_worker(setup):
    index = FakeIndex()
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    assert (await IngestionJob.get(setup["job"].id)).attempts == 1


async def test_failed_verification_leaves_nothing_searchable(setup):
    index = FakeIndex(drop_points=1)  # Qdrant "loses" a vector
    with pytest.raises(Exception, match="Expected"):
        await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    job = await IngestionJob.get(setup["job"].id)
    assert job.status == IngestionStatus.FAILED and "Expected" in job.error_message
    assert (await NCERTDocument.get(setup["document"].id)).ingestion_status == IngestionStatus.FAILED
    assert index.points == {}
    assert await NCERTChunk.find(NCERTChunk.document_id == setup["document"].id).count() == 0


async def test_retry_after_failure_rebuilds_without_duplicates(setup):
    with pytest.raises(Exception):
        await processor.process_ingestion_job(str(setup["job"].id), index=FakeIndex(drop_points=1), embeddings=_embeddings())
    await IngestionJob.find_one(IngestionJob.id == setup["job"].id).update({"$set": {"status": "pending"}})
    index = FakeIndex()
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    chunks = await NCERTChunk.find(NCERTChunk.document_id == setup["document"].id, NCERTChunk.chunk_type == ChunkType.CHILD).count()
    assert chunks == len(index.points) == setup["children"]
    assert (await IngestionJob.get(setup["job"].id)).attempts == 2


async def test_inactive_book_is_indexed_but_hidden_until_reactivated(setup):
    book = setup["book"]
    book.status = NCERTContentStatus.INACTIVE
    await book.save()
    index = FakeIndex()
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    assert all(p["status"] == "inactive" for p in index.points.values())

    book.status = NCERTContentStatus.ACTIVE
    await book.save()
    await apply_book_visibility(book, index)
    assert all(p["status"] == "active" for p in index.points.values())
    assert await NCERTChunk.find(NCERTChunk.document_id == setup["document"].id, NCERTChunk.status == NCERTContentStatus.INACTIVE).count() == 0

    book.is_current_version = False  # superseded edition stops answering questions
    await book.save()
    await apply_book_visibility(book, index)
    assert all(p["status"] == "inactive" for p in index.points.values())


async def test_cancellation_mid_job_cleans_up(setup, monkeypatch):
    real_progress = processor._progress

    async def cancel_then_progress(job, percent, **fields):
        await IngestionJob.find_one(IngestionJob.id == job.id).update({"$set": {"status": "cancelled"}})
        await real_progress(job, percent, **fields)

    monkeypatch.setattr(processor, "_progress", cancel_then_progress)
    index = FakeIndex()
    await processor.process_ingestion_job(str(setup["job"].id), index=index, embeddings=_embeddings())
    assert index.points == {}
    assert (await NCERTDocument.get(setup["document"].id)).ingestion_status == IngestionStatus.CANCELLED


async def test_stalled_and_unqueued_jobs_are_requeued(setup):
    old = utc_now() - timedelta(hours=1)
    await IngestionJob.find_one(IngestionJob.id == setup["job"].id).update({"$set": {"status": "processing", "updated_at": old}})
    fresh = await IngestionJob(book_id=setup["book"].id, document_id=setup["document"].id).insert()  # recent: left alone
    assert await processor.recover_stalled_jobs() == 1
    assert setup["queued"] == [str(setup["job"].id)]
    assert (await IngestionJob.get(setup["job"].id)).status == IngestionStatus.PENDING
    assert str(fresh.id) not in setup["queued"]


def test_chunk_ids_are_unique_per_document():
    from beanie import PydanticObjectId

    a, b = PydanticObjectId(), PydanticObjectId()
    assert processor.chunk_id_for(a, 1, "same text") != processor.chunk_id_for(b, 1, "same text")
    assert processor.chunk_id_for(a, 1, "same text") == processor.chunk_id_for(a, 1, "same text")
