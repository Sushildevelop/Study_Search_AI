from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.permissions import require_permission
from app.models.auth import RoleName, User, UserSession, UserStatus
from app.schemas.user_management import UserAdminUpdate, UserListResponse, UserResponse

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/access-check")
async def access_check(user: User = Depends(require_permission("system:read"))) -> dict[str, object]:
    return {"success": True, "role": user.role_name}


@router.get("/users", response_model=UserListResponse)
async def list_users(
    _: User = Depends(require_permission("users:read")),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    role: RoleName | None = None,
    status: UserStatus | None = None,
):
    filters = []
    if role:
        filters.append(User.role_name == role)
    if status:
        filters.append(User.status == status)
    query = User.find(*filters) if filters else User.find_all()
    total = await query.count()
    users = await query.sort(-User.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return UserListResponse(items=[UserResponse.from_user(user) for user in users], page=page, page_size=page_size, total=total)


@router.patch("/users/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    data: UserAdminUpdate,
    _: User = Depends(require_permission("users:manage")),
):
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if data.role is not None:
        user.role_name = data.role
    if data.status is not None:
        user.status = data.status
        if data.status != UserStatus.ACTIVE:
            await UserSession.find(
                UserSession.user_id == str(user.id),
                UserSession.revoked_at == None,
            ).update({"$set": {"revoked_at": datetime.now(timezone.utc)}})
    if data.full_name is not None:
        user.full_name = data.full_name.strip()
    if data.language is not None:
        user.language = data.language
    user.updated_at = datetime.now(timezone.utc)
    await user.save()
    return UserResponse.from_user(user)
