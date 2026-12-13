from datetime import datetime, timezone

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from app.api.dependencies import require_permission
from app.core.clock import as_utc
from app.ingestion.exceptions import FileTooLargeError, UnsupportedFileTypeError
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
    book = await NCERTBook.get(PydanticObjectId(book_id)) if PydanticObjectId.is_valid(book_id) else None
    if not book:
        raise HTTPException(status_code=404, detail="NCERT book not found")

    content = await file.read()
    try:
        validate_file_metadata(file.filename or "document.pdf", file.content_type, len(content))
    except UnsupportedFileTypeError as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    except FileTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    if not content:
        raise HTTPException(status_code=422, detail="The uploaded file is empty")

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


def _job_payload(job: IngestionJob, filename: str | None = None, book_name: str | None = None) -> dict:
    return {
        "id": str(job.id),
        "book_id": str(job.book_id),
        "book_name": book_name,
        "document_id": str(job.document_id) if job.document_id else None,
        "filename": filename,
        "status": job.status.value,
        "progress_percent": job.progress_percent,
        "pages_processed": job.pages_processed,
        "chunks_created": job.chunks_created,
        "chunks_embedded": job.chunks_embedded,
        "attempts": job.attempts,
        "error_message": job.error_message,
        "created_at": as_utc(job.created_at).isoformat(),
        "updated_at": as_utc(job.updated_at).isoformat(),
        "completed_at": as_utc(job.completed_at).isoformat() if job.completed_at else None,
    }


async def _job_or_404(job_id: str) -> IngestionJob:
    job = await IngestionJob.get(PydanticObjectId(job_id)) if PydanticObjectId.is_valid(job_id) else None
    if not job:
        raise HTTPException(status_code=404, detail="Ingestion job not found")
    return job


@router.get("/jobs")
async def list_ingestion_jobs(
    _: User = Depends(require_permission("content:read")),
    book_id: str | None = Query(None, max_length=64),
    status: IngestionStatus | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
):
    """Ingestion jobs, newest first, optionally for one book or in one state (for the library screen)."""
    query: dict = {}
    if book_id:
        if not PydanticObjectId.is_valid(book_id):
            raise HTTPException(status_code=404, detail="NCERT book not found")
        query["book_id"] = PydanticObjectId(book_id)
    if status:
        query["status"] = status.value
    finder = IngestionJob.find(query)
    total = await finder.count()
    jobs = await finder.sort(-IngestionJob.created_at, -IngestionJob.id).skip((page - 1) * page_size).limit(page_size).to_list()
    document_ids = [job.document_id for job in jobs if job.document_id]
    names = {
        str(document.id): document.filename
        for document in await NCERTDocument.find({"_id": {"$in": document_ids}}).to_list()
    } if document_ids else {}
    book_ids = list({job.book_id for job in jobs})
    book_names = {
        str(book.id): book.name for book in await NCERTBook.find({"_id": {"$in": book_ids}}).to_list()
    } if book_ids else {}
    return {
        "success": True,
        "items": [_job_payload(job, names.get(str(job.document_id)), book_names.get(str(job.book_id))) for job in jobs],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/jobs/{job_id}")
async def get_ingestion_job(
    job_id: str,
    _: User = Depends(require_permission("content:read")),
):
    job = await _job_or_404(job_id)
    document = await NCERTDocument.get(job.document_id) if job.document_id else None
    book = await NCERTBook.get(job.book_id)
    return {"success": True, "job": _job_payload(job, document.filename if document else None, book.name if book else None)}


@router.post("/jobs/{job_id}/retry", status_code=202)
async def retry_ingestion_job(job_id: str, _: User = Depends(require_permission("content:manage"))):
    job = await _job_or_404(job_id)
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
    job = await _job_or_404(job_id)
    if job.status in {IngestionStatus.COMPLETED, IngestionStatus.CANCELLED}:
        raise HTTPException(status_code=409, detail="Job cannot be cancelled in its current state")
    job.status = IngestionStatus.CANCELLED
    job.updated_at = datetime.now(timezone.utc)
    await job.save()
    return {"success": True, "job_id": str(job.id), "status": job.status.value}
