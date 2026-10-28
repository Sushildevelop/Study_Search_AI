from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

from beanie import PydanticObjectId

from app.ingestion.pipeline import prepare_document
from app.models.ncert import ChunkType, IngestionJob, IngestionStatus, NCERTBook, NCERTChunk, NCERTDocument
from app.embeddings.indexer import index_document_chunks


async def process_ingestion_job(job_id: str) -> None:
    job = await IngestionJob.get(PydanticObjectId(job_id))
    if not job or not job.document_id:
        raise ValueError("Invalid ingestion job")

    document = await NCERTDocument.get(job.document_id)
    book = await NCERTBook.get(job.book_id)
    if not document or not book:
        raise ValueError("Ingestion references missing document or book")

    job.status = IngestionStatus.PROCESSING
    job.started_at = datetime.now(timezone.utc)
    job.updated_at = datetime.now(timezone.utc)
    await job.save()
    document.ingestion_status = IngestionStatus.PROCESSING
    document.updated_at = datetime.now(timezone.utc)
    await document.save()

    try:
        content = Path(document.source_path).read_bytes()
        prepared = prepare_document(content)

        await NCERTChunk.find(NCERTChunk.document_id == document.id).delete()

        sequence_to_id: dict[int, PydanticObjectId] = {}
        records = []
        for draft in prepared.chunks:
            chunk_object_id = PydanticObjectId()
            sequence_to_id[draft.sequence] = chunk_object_id
            parent_id = sequence_to_id.get(draft.parent_sequence) if draft.parent_sequence is not None else None
            records.append(
                NCERTChunk(
                    id=chunk_object_id,
                    # Keyed by the document id, so the same PDF uploaded to two books never shares chunk or vector ids.
                    chunk_id=sha256(f"{document.id}:{draft.sequence}:{draft.content}".encode()).hexdigest(),
                    book_id=book.id,
                    document_id=document.id,
                    chunk_type=ChunkType(draft.chunk_type),
                    parent_chunk_id=parent_id,
                    content=draft.content,
                    normalized_content=draft.content,
                    sequence=draft.sequence,
                    page_number=draft.page_number,
                    heading_path=draft.heading_path,
                    class_level=book.class_level,
                    subject=book.subject,
                    language=book.language,
                    book_name=book.name,
                    chapter_name=draft.heading_path[0] if draft.heading_path else None,
                    section_name=draft.heading_path[-1] if len(draft.heading_path) > 1 else None,
                    content_hash=sha256(draft.content.encode()).hexdigest(),
                    token_count=len(draft.content.split()),
                    document_version=document.document_version,
                    status=document.status,
                )
            )

        if records:
            await NCERTChunk.insert_many(records)

        embedded_count = await index_document_chunks(str(document.id))

        document.page_count = prepared.page_count
        document.ingestion_status = IngestionStatus.COMPLETED
        document.updated_at = datetime.now(timezone.utc)
        await document.save()

        job.status = IngestionStatus.COMPLETED
        job.progress_percent = 100
        job.pages_processed = prepared.page_count
        job.chunks_created = len(records)
        job.chunks_embedded = embedded_count
        job.updated_at = datetime.now(timezone.utc)
        job.completed_at = datetime.now(timezone.utc)
        await job.save()
    except Exception as exc:
        document.ingestion_status = IngestionStatus.FAILED
        document.updated_at = datetime.now(timezone.utc)
        await document.save()
        job.status = IngestionStatus.FAILED
        job.error_message = str(exc)[:1000]
        job.updated_at = datetime.now(timezone.utc)
        await job.save()
        raise
