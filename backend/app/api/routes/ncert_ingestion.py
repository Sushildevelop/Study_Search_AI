from datetime import datetime, timezone

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.core.permissions import require_permission
from app.ingestion.file_validation import validate_file_metadata
from app.models.auth import User
from app.ingestion.storage import save_document
from app.ingestion.queue import enqueue_ingestion_job
from app.models.ncert import IngestionJob, IngestionStatus, NCERTBook, NCERTDocument

router = APIRouter(prefix="/admin/ncert/ingestion", tags=["Admin - NCERT Ingestion"])


@router.post("/books/{book_id}/documents", status_code=202)
async def create_ingestion_job(
    book_id: str,
    file: UploadFile = File(...),
    user: User = Depends(require_permission("content:manage")),
):
    book = await NCERTBook.get(PydanticObjectId(book_id))
    if not book:
        raise HTTPException(status_code=404, detail="NCERT book not found")

    content = await file.read()
    validate_file_metadata(file.filename or "document.pdf", file.content_type, len(content))

    import hashlib
    content_hash = hashlib.sha256(content).hexdigest()
    duplicate = await NCERTDocument.find_one(
        NCERTDocument.book_id == book.id,
        NCERTDocument.content_hash == content_hash,
        NCERTDocument.status != "archived",
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="Document already exists for this book")

    document = NCERTDocument(
        book_id=book.id,
        filename=file.filename or "document.pdf",
        source_path=save_document(content, content_hash),
        mime_type=file.content_type or "application/pdf",
        content_hash=content_hash,
        document_version=book.version,
        uploaded_by=str(user.id),
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    await document.insert()

    job = IngestionJob(
        book_id=book.id,
        document_id=document.id,
        status=IngestionStatus.PENDING,
        requested_by=str(user.id),
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    await job.insert()
    await enqueue_ingestion_job(str(job.id))

    return {
        "success": True,
        "message": "Ingestion job created",
        "job_id": str(job.id),
        "document_id": str(document.id),
        "status": job.status.value,
    }


@router.get("/jobs/{job_id}")
async def get_ingestion_job(
    job_id: str,
    _: User = Depends(require_permission("content:read")),
):
    job = await IngestionJob.get(PydanticObjectId(job_id))
    if not job:
        raise HTTPException(status_code=404, detail="Ingestion job not found")
    return {
        "success": True,
        "job": {
            "id": str(job.id),
            "book_id": str(job.book_id),
            "document_id": str(job.document_id) if job.document_id else None,
            "status": job.status.value,
            "progress_percent": job.progress_percent,
            "pages_processed": job.pages_processed,
            "chunks_created": job.chunks_created,
            "chunks_embedded": job.chunks_embedded,
            "error_message": job.error_message,
        },
    }


@router.post("/jobs/{job_id}/retry", status_code=202)
async def retry_ingestion_job(job_id: str, _: User = Depends(require_permission("content:manage"))):
    job = await IngestionJob.get(PydanticObjectId(job_id))
    if not job:
        raise HTTPException(status_code=404, detail="Ingestion job not found")
    if job.status not in {IngestionStatus.FAILED, IngestionStatus.CANCELLED}:
        raise HTTPException(status_code=409, detail="Only failed or cancelled jobs can be retried")
    job.status = IngestionStatus.PENDING
    job.progress_percent = 0
    job.error_message = None
    job.updated_at = datetime.now(timezone.utc)
    await job.save()
    await enqueue_ingestion_job(str(job.id))
    return {"success": True, "job_id": str(job.id), "status": job.status.value}


@router.post("/jobs/{job_id}/cancel")
async def cancel_ingestion_job(job_id: str, _: User = Depends(require_permission("content:manage"))):
    job = await IngestionJob.get(PydanticObjectId(job_id))
    if not job:
        raise HTTPException(status_code=404, detail="Ingestion job not found")
    if job.status in {IngestionStatus.COMPLETED, IngestionStatus.CANCELLED}:
        raise HTTPException(status_code=409, detail="Job cannot be cancelled in its current state")
    job.status = IngestionStatus.CANCELLED
    job.updated_at = datetime.now(timezone.utc)
    await job.save()
    return {"success": True, "job_id": str(job.id), "status": job.status.value}
