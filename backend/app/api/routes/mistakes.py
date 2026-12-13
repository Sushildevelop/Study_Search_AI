import base64
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Request, UploadFile, status

from app.api.dependencies import current_user
from app.core.clock import as_utc
from app.core.config import settings
from app.core.exceptions import AppError
from app.core.rate_limit import enforce_rate_limit
from app.mistakes.preprocess import UploadRejected
from app.models.auth import User
from app.models.mistakes import MistakeCheck
from app.schemas.mistakes import (
    CheckAllowanceResponse, FindingFeedbackRequest, MistakeCheckListResponse, MistakeCheckResponse, MistakeCheckSummary,
    PageImageResponse,
)
from app.services.mistake_checks import MistakeCheckService

router = APIRouter(prefix="/mistakes", tags=["mistakes"])

UPLOAD_RATE_PER_MINUTE = 6


def summary(check: MistakeCheck) -> MistakeCheckSummary:
    return MistakeCheckSummary(
        id=str(check.id), status=check.status.value, title=check.title, subject=check.subject or check.subject_hint,
        class_level=check.class_level or check.class_hint, score=check.score, finding_count=check.finding_count,
        page_count=check.page_count, created_at=as_utc(check.created_at),
    )


def detail(check: MistakeCheck, *, cached: bool = False, allowance: CheckAllowanceResponse | None = None) -> MistakeCheckResponse:
    return MistakeCheckResponse(
        **summary(check).model_dump(), language=check.language, page_sizes=check.page_sizes,
        report=check.report or None, error=check.error, cached=cached, allowance=allowance,
    )


async def _read_upload(upload: UploadFile) -> bytes:
    limit = settings.mistake_max_upload_mb * 1024 * 1024
    content = await upload.read(limit + 1)
    if len(content) > limit:
        raise AppError(f"Each file must be under {settings.mistake_max_upload_mb} MB.", code="file_too_large", status_code=413)
    if not content:
        raise UploadRejected("One of the files is empty.", code="empty_file")
    return content


@router.get("/allowance", response_model=CheckAllowanceResponse)
async def allowance(user: Annotated[User, Depends(current_user)]):
    return await MistakeCheckService().allowance.status(user)


@router.post("/checks", response_model=MistakeCheckResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_check(
    request: Request,
    background: BackgroundTasks,
    user: Annotated[User, Depends(current_user)],
    files: Annotated[list[UploadFile], File(description="Photos (JPG/PNG/WEBP) or a PDF of the answer, in page order")],
    subject: Annotated[str | None, Form(max_length=40)] = None,
    class_level: Annotated[int | None, Form(ge=1, le=12)] = None,
    note: Annotated[str | None, Form(max_length=1000, description="The question, or anything the checker should know")] = None,
    language: Annotated[Literal["en", "hi", "hinglish"], Form()] = "en",
):
    await enforce_rate_limit(request, bucket="mistake-checks", limit=UPLOAD_RATE_PER_MINUTE, identifier=str(user.id))
    if not files:
        raise UploadRejected("Add at least one photo or PDF.", code="no_files")
    if len(files) > settings.mistake_max_pages:
        raise UploadRejected(f"Please upload at most {settings.mistake_max_pages} pages per check.", code="too_many_pages")
    contents = [await _read_upload(upload) for upload in files]
    service = MistakeCheckService()
    check, cached, quota = await service.create(
        user, contents, subject=(subject or "").strip().lower() or None, class_level=class_level,
        note=(note or "").strip() or None, language=language,
    )
    if not cached:
        background.add_task(service.run, check.id)
    return detail(check, cached=cached, allowance=quota)


@router.get("/checks", response_model=MistakeCheckListResponse)
async def list_checks(
    user: Annotated[User, Depends(current_user)],
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
):
    items, total = await MistakeCheckService().list_checks(user, page=page, page_size=page_size)
    return MistakeCheckListResponse(items=[summary(item) for item in items], page=page, page_size=page_size, total=total)


@router.get("/checks/{check_id}", response_model=MistakeCheckResponse)
async def get_check(check_id: str, user: Annotated[User, Depends(current_user)]):
    return detail(await MistakeCheckService().get(user, check_id))


@router.get("/checks/{check_id}/pages/{number}", response_model=PageImageResponse)
async def page_image(check_id: str, number: int, user: Annotated[User, Depends(current_user)]):
    content = await MistakeCheckService().page_image(user, check_id, number)
    return PageImageResponse(page=number, data_url="data:image/jpeg;base64," + base64.b64encode(content).decode("ascii"))


@router.post("/checks/{check_id}/retry", response_model=MistakeCheckResponse, status_code=status.HTTP_202_ACCEPTED)
async def retry_check(check_id: str, background: BackgroundTasks, user: Annotated[User, Depends(current_user)]):
    service = MistakeCheckService()
    check, quota = await service.retry(user, check_id)
    background.add_task(service.run, check.id)
    return detail(check, allowance=quota)


@router.post("/checks/{check_id}/findings/{finding_id}/feedback", response_model=MistakeCheckResponse)
async def finding_feedback(check_id: str, finding_id: str, data: FindingFeedbackRequest, user: Annotated[User, Depends(current_user)]):
    return detail(await MistakeCheckService().set_dispute(user, check_id, finding_id, data.disputed))


@router.delete("/checks/{check_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_check(check_id: str, user: Annotated[User, Depends(current_user)]):
    await MistakeCheckService().delete(user, check_id)
