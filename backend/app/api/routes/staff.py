from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import client_info, require_permission
from app.models.auth import User
from app.schemas.staff import (
    LearnerListResponse,
    ReviewItem,
    ReviewListResponse,
    ReviewResolveRequest,
    StaffAccessResponse,
    StaffOverviewResponse,
    StaffRange,
    StaffUsersResponse,
)
from app.services import staff as staff_service
from app.services.auth.context import ClientInfo

router = APIRouter(prefix="/staff", tags=["Staff"])


@router.get("/access-check", response_model=StaffAccessResponse)
async def access_check(user: User = Depends(require_permission("reports:read"))) -> StaffAccessResponse:
    return StaffAccessResponse(role=user.role_name)


@router.get("/users", response_model=StaffUsersResponse)
async def operational_users(user: User = Depends(require_permission("users:read"))) -> StaffUsersResponse:
    return StaffUsersResponse(message="Staff user visibility is permission controlled", role=user.role_name)


@router.get("/overview", response_model=StaffOverviewResponse)
async def overview(
    _: User = Depends(require_permission("reports:read")),
    range_key: StaffRange = Query("7d", alias="range"),
) -> StaffOverviewResponse:
    """Tutor quality and workload for the range, each compared with the range before it."""
    return await staff_service.build_overview(range_key)


@router.get("/reviews", response_model=ReviewListResponse)
async def reviews(
    _: User = Depends(require_permission("reports:read")),
    status: Literal["open", "resolved", "dismissed", "all"] = "open",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
) -> ReviewListResponse:
    """Answers learners rated "not helpful", with the question and answer, newest first."""
    return await staff_service.list_reviews(status, page=page, page_size=page_size)


@router.post("/reviews/{feedback_id}", response_model=ReviewItem)
async def resolve_review(
    feedback_id: str,
    data: ReviewResolveRequest,
    client: Annotated[ClientInfo, Depends(client_info)],
    staff: User = Depends(require_permission("reviews:manage")),
) -> ReviewItem:
    return await staff_service.resolve_review(feedback_id, data.resolution, data.note, staff, client)


@router.get("/learners", response_model=LearnerListResponse)
async def learners(
    _: User = Depends(require_permission("users:read")),
    q: str | None = Query(None, max_length=120),
    sort: Literal["recent", "active"] = "recent",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> LearnerListResponse:
    return await staff_service.list_learners(q=q, sort=sort, page=page, page_size=page_size)
