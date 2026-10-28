from fastapi import APIRouter, Depends

from app.api.dependencies import require_permission
from app.models.auth import User
from app.schemas.staff import StaffAccessResponse, StaffUsersResponse

router = APIRouter(prefix="/staff", tags=["Staff"])


@router.get("/access-check", response_model=StaffAccessResponse)
async def access_check(user: User = Depends(require_permission("reports:read"))) -> StaffAccessResponse:
    return StaffAccessResponse(role=user.role_name)


@router.get("/users", response_model=StaffUsersResponse)
async def operational_users(user: User = Depends(require_permission("users:read"))) -> StaffUsersResponse:
    return StaffUsersResponse(message="Staff user visibility is permission controlled", role=user.role_name)
