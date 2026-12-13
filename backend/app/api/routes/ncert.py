from datetime import datetime, timezone

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.errors import DuplicateKeyError

from app.api.dependencies import require_permission
from app.ingestion.visibility import apply_book_visibility
from app.models.auth import User
from app.models.ncert import NCERTBook, NCERTContentStatus
from app.schemas.ncert import NCERTBookCreate, NCERTBookResponse, NCERTBookUpdate, NCERTListResponse

router = APIRouter(prefix="/admin/ncert/books", tags=["Admin - NCERT"])


def to_response(book: NCERTBook) -> NCERTBookResponse:
    return NCERTBookResponse(
        id=str(book.id), name=book.name, code=book.code,
        class_level=book.class_level, subject=book.subject,
        language=book.language, version=book.version,
        status=book.status.value, is_current_version=book.is_current_version,
    )


@router.get("", response_model=NCERTListResponse)
async def list_books(
    _: User = Depends(require_permission("content:read")),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    class_level: int | None = Query(None, ge=1, le=12),
    subject: str | None = None,
    language: str | None = None,
    active_only: bool = True,
):
    filters = []
    if class_level is not None:
        filters.append(NCERTBook.class_level == class_level)
    if subject:
        filters.append(NCERTBook.subject == subject)
    if language:
        filters.append(NCERTBook.language == language)
    if active_only:
        filters.extend([NCERTBook.status == NCERTContentStatus.ACTIVE, NCERTBook.is_current_version == True])
    query = NCERTBook.find(*filters) if filters else NCERTBook.find_all()
    total = await query.count()
    items = await query.sort(-NCERTBook.updated_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return NCERTListResponse(items=[to_response(x) for x in items], page=page, page_size=page_size, total=total)


@router.post("", response_model=NCERTBookResponse, status_code=201)
async def create_book(data: NCERTBookCreate, user: User = Depends(require_permission("content:manage"))):
    existing = await NCERTBook.find_one(NCERTBook.code == data.code, NCERTBook.version == data.version)
    if existing:
        raise HTTPException(status_code=409, detail="NCERT book version already exists")
    book = NCERTBook(**data.model_dump(), created_at=datetime.now(timezone.utc), updated_at=datetime.now(timezone.utc))
    try:
        await book.insert()
    except DuplicateKeyError:
        # Lost a race with a parallel create of the same code and version.
        raise HTTPException(status_code=409, detail="NCERT book version already exists") from None
    return to_response(book)


@router.patch("/{book_id}", response_model=NCERTBookResponse)
async def update_book(book_id: str, data: NCERTBookUpdate, _: User = Depends(require_permission("content:manage"))):
    book = await NCERTBook.get(PydanticObjectId(book_id)) if PydanticObjectId.is_valid(book_id) else None
    if not book:
        raise HTTPException(status_code=404, detail="NCERT book not found")
    changes = data.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(book, key, value)
    book.updated_at = datetime.now(timezone.utc)
    await book.save()
    if {"status", "is_current_version"} & changes.keys():
        # Deactivated or superseded books must stop answering questions in both search stores.
        await apply_book_visibility(book)
    return to_response(book)
