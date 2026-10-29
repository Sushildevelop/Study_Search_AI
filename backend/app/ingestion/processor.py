"""Runs one ingestion job: parse → chunk → store (hidden) → embed and index (hidden) → verify → publish.

Consistency between MongoDB and Qdrant (they share no transaction):
* A job is claimed with an atomic PENDING → PROCESSING update, so two workers never process one document.
* Chunks and vectors are written with status INACTIVE; every search filters on ACTIVE, so a half-indexed
  document is never visible.
* Before publishing, the Qdrant point count must equal the number of child chunks in MongoDB.
* Publishing flips Qdrant first, then MongoDB. Any failure leaves the document hidden and the job FAILED,
  and a retry rebuilds both stores from scratch (point ids are deterministic, so nothing duplicates).
* A worker that dies mid-job leaves it PROCESSING; ``recover_stalled_jobs`` re-queues it.
"""

import asyncio
from datetime import datetime, timedelta
from hashlib import sha256
import logging

from beanie import PydanticObjectId
from pymongo import ReturnDocument

from app.core.clock import utc_now
from app.core.config import settings
from app.core.qdrant import connect_qdrant
from app.embeddings.indexer import index_document_chunks
from app.embeddings.service import EmbeddingService
from app.ingestion.exceptions import IndexingVerificationError, IngestionCancelled, IngestionError
from app.ingestion.pipeline import prepare_document
from app.ingestion.queue import enqueue_ingestion_job
from app.ingestion.visibility import is_searchable, set_documents_visibility
from app.models.ncert import ChunkType, IngestionJob, IngestionStatus, NCERTBook, NCERTChunk, NCERTContentStatus, NCERTDocument
from app.rag.qdrant_index import QdrantIndex

logger = logging.getLogger(__name__)

# A PROCESSING job untouched for this long is assumed to belong to a crashed worker.
STALLED_AFTER = timedelta(minutes=30)
# A PENDING job this old was probably never queued (Redis was down when it was created).
UNQUEUED_AFTER = timedelta(minutes=10)


def chunk_id_for(document_id: PydanticObjectId, sequence: int, content: str) -> str:
    # Keyed by the document id, so the same PDF uploaded to two books never shares chunk or vector ids.
    return sha256(f"{document_id}:{sequence}:{content}".encode()).hexdigest()


async def _claim(job_id: PydanticObjectId) -> IngestionJob | None:
    now = utc_now()
    raw = await IngestionJob.get_motor_collection().find_one_and_update(
        {"_id": job_id, "status": IngestionStatus.PENDING.value},
        {"$set": {"status": IngestionStatus.PROCESSING.value, "started_at": now, "updated_at": now, "error_message": None},
         "$inc": {"attempts": 1}},
        return_document=ReturnDocument.AFTER,
    )
    return IngestionJob.model_validate(raw) if raw else None


async def _progress(job: IngestionJob, percent: int, **fields) -> None:
    """Persist progress, and stop if the job was cancelled meanwhile."""
    current = await IngestionJob.get(job.id)
    if current is None or current.status == IngestionStatus.CANCELLED:
        raise IngestionCancelled("Job was cancelled")
    await IngestionJob.find_one(IngestionJob.id == job.id).update(
        {"$set": {"progress_percent": percent, "updated_at": utc_now(), **fields}}
    )


async def _remove_document_content(document_id: PydanticObjectId, index: QdrantIndex) -> None:
    await index.delete_document_chunks(str(document_id))
    await NCERTChunk.find(NCERTChunk.document_id == document_id).delete()


def _chunk_records(prepared, document: NCERTDocument, book: NCERTBook) -> list[NCERTChunk]:
    sequence_to_id: dict[int, PydanticObjectId] = {}
    records = []
    for draft in prepared.chunks:
        object_id = PydanticObjectId()
        sequence_to_id[draft.sequence] = object_id
        records.append(
            NCERTChunk(
                id=object_id,
                chunk_id=chunk_id_for(document.id, draft.sequence, draft.content),
                book_id=book.id,
                chapter_id=document.chapter_id,
                section_id=document.section_id,
                document_id=document.id,
                chunk_type=ChunkType(draft.chunk_type),
                parent_chunk_id=sequence_to_id.get(draft.parent_sequence) if draft.parent_sequence is not None else None,
                content=draft.content,
                normalized_content=draft.content,
                sequence=draft.sequence,
                page_number=draft.page_number,
                page_end=draft.page_end,
                heading_path=draft.heading_path,
                class_level=book.class_level,
                subject=book.subject,
                language=book.language,
                book_name=book.name,
                chapter_name=draft.heading_path[0] if draft.heading_path else None,
                section_name=draft.heading_path[-1] if len(draft.heading_path) > 1 else None,
                content_hash=sha256(draft.content.encode()).hexdigest(),
                token_count=draft.word_count,
                embedding_model=settings.openai_embedding_model if draft.chunk_type == "child" else None,
                chunking_version=prepared.chunking_version,
                document_version=document.document_version,
                # Hidden until the vectors are verified.
                status=NCERTContentStatus.INACTIVE,
            )
        )
    return records


async def process_ingestion_job(
    job_id: str, *, index: QdrantIndex | None = None, embeddings: EmbeddingService | None = None
) -> None:
    job = await _claim(PydanticObjectId(job_id))
    if job is None:
        logger.info("Ingestion job %s is not pending (already claimed, cancelled or finished); skipping", job_id)
        return
    document = await NCERTDocument.get(job.document_id) if job.document_id else None
    book = await NCERTBook.get(job.book_id)
    if document is None or book is None:
        await _fail(job, None, "Ingestion references a missing document or book")
        return

    index = index or QdrantIndex(await connect_qdrant())
    try:
        await NCERTDocument.find_one(NCERTDocument.id == document.id).update(
            {"$set": {"ingestion_status": IngestionStatus.PROCESSING.value, "updated_at": utc_now()}}
        )
        content = await asyncio.to_thread(_read_file, document.source_path)
        prepared = await asyncio.to_thread(prepare_document, content)
        await _progress(job, 30, pages_processed=prepared.page_count)

        # Start from a clean slate so a retry or re-ingestion cannot leave stale chunks behind.
        await _remove_document_content(document.id, index)
        records = _chunk_records(prepared, document, book)
        if records:
            await NCERTChunk.insert_many(records)
        children = sum(1 for record in records if record.chunk_type == ChunkType.CHILD)
        await _progress(job, 50, chunks_created=len(records))

        embedded = await index_document_chunks(
            document.id, status=NCERTContentStatus.INACTIVE.value, index=index, embeddings=embeddings
        )
        await _progress(job, 85, chunks_embedded=embedded)

        indexed = await index.count_document_chunks(str(document.id))
        if indexed != children or embedded != children:
            raise IndexingVerificationError(f"Expected {children} vectors in Qdrant, found {indexed}")

        if is_searchable(book, document):
            await set_documents_visibility([document.id], True, index)
        now = utc_now()
        await NCERTDocument.find_one(NCERTDocument.id == document.id).update({"$set": {
            "ingestion_status": IngestionStatus.COMPLETED.value,
            "page_count": prepared.page_count,
            "chunk_count": children,
            "parser_version": prepared.parser_version,
            "chunking_version": prepared.chunking_version,
            "embedding_model": settings.openai_embedding_model,
            "indexed_at": now,
            "updated_at": now,
        }})
        await IngestionJob.find_one(IngestionJob.id == job.id).update({"$set": {
            "status": IngestionStatus.COMPLETED.value, "progress_percent": 100, "completed_at": now, "updated_at": now,
        }})
        logger.info("Ingested document %s: %d pages, %d searchable chunks", document.id, prepared.page_count, children)
    except IngestionCancelled:
        await _cleanup(document.id, index)
        await NCERTDocument.find_one(NCERTDocument.id == document.id).update(
            {"$set": {"ingestion_status": IngestionStatus.CANCELLED.value, "updated_at": utc_now()}}
        )
        logger.info("Ingestion job %s cancelled", job_id)
    except Exception as exc:
        await _cleanup(document.id, index)
        message = str(exc) if isinstance(exc, IngestionError) else "Processing failed. Check the worker logs."
        await _fail(job, document, message[:1000])
        raise


def _read_file(path: str) -> bytes:
    with open(path, "rb") as handle:
        return handle.read()


async def _cleanup(document_id: PydanticObjectId, index: QdrantIndex) -> None:
    """Best effort: leave nothing half-indexed behind. A failure here is logged; retry rebuilds anyway."""
    try:
        await _remove_document_content(document_id, index)
    except Exception:
        logger.exception("Could not clean up partial ingestion of document %s", document_id)


async def _fail(job: IngestionJob, document: NCERTDocument | None, message: str) -> None:
    now = utc_now()
    await IngestionJob.find_one(IngestionJob.id == job.id).update(
        {"$set": {"status": IngestionStatus.FAILED.value, "error_message": message, "updated_at": now}}
    )
    if document is not None:
        await NCERTDocument.find_one(NCERTDocument.id == document.id).update(
            {"$set": {"ingestion_status": IngestionStatus.FAILED.value, "updated_at": now}}
        )


async def recover_stalled_jobs(now: datetime | None = None) -> int:
    """Re-queue jobs a crashed worker left PROCESSING, and PENDING jobs that never reached the queue."""
    now = now or utc_now()
    stalled = await IngestionJob.find(
        IngestionJob.status == IngestionStatus.PROCESSING, IngestionJob.updated_at < now - STALLED_AFTER
    ).to_list()
    for job in stalled:
        await IngestionJob.get_motor_collection().update_one(
            {"_id": job.id, "status": IngestionStatus.PROCESSING.value, "updated_at": job.updated_at},
            {"$set": {"status": IngestionStatus.PENDING.value, "updated_at": now}},
        )
    pending = await IngestionJob.find(
        IngestionJob.status == IngestionStatus.PENDING, IngestionJob.updated_at < now - UNQUEUED_AFTER
    ).to_list()
    if pending:
        # Touch them so a long queue backlog is not re-queued again on every recovery pass.
        await IngestionJob.find({"_id": {"$in": [job.id for job in pending]}}).update_many({"$set": {"updated_at": now}})
    jobs = {str(job.id) for job in stalled} | {str(job.id) for job in pending}
    for job_id in jobs:
        # Safe even if the job is also still queued: only one worker can claim it.
        await enqueue_ingestion_job(job_id)
    if jobs:
        logger.warning("Re-queued %d stalled or unqueued ingestion jobs", len(jobs))
    return len(jobs)
