from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.dependencies import client_info, require_permission
from app.core.clock import utc_now
from app.core.exceptions import NotFoundError
from app.models.auth import AuditLog, RoleName, User, UserSession, UserStatus
from app.schemas.auth import UserResponse
from app.schemas.user_management import (
    StaffCreateRequest,
    StaffCreateResponse,
    UserAdminUpdate,
    UserListResponse,
)
from app.services import users as user_service
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.auth.sessions import revoke_session as revoke_user_session

router = APIRouter(prefix="/admin", tags=["Admin"])

Client = Annotated[ClientInfo, Depends(client_info)]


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
    q: str | None = Query(None, max_length=120),
):
    users, total = await user_service.list_users(page=page, page_size=page_size, role=role, status=status, search=q)
    return UserListResponse(items=[UserResponse.from_user(user) for user in users], page=page, page_size=page_size, total=total)


@router.post("/staff", response_model=StaffCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_staff(
    data: StaffCreateRequest,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
):
    user, temporary_password = await user_service.create_staff(data, admin, client)
    return StaffCreateResponse(user=UserResponse.from_user(user), temporary_password=temporary_password)


@router.patch("/users/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    data: UserAdminUpdate,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
):
    return UserResponse.from_user(await user_service.update_user(user_id, data, admin, client))


@router.post("/users/{user_id}/sessions/revoke", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_user_sessions(
    user_id: str,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
):
    await user_service.revoke_all_sessions(user_id, admin, client)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/audit-logs")
async def audit_logs(
    _: User = Depends(require_permission("system:read")),
    page: int = 1,
    page_size: int = 50,
):
    page = max(page, 1)
    page_size = min(max(page_size, 1), 100)
    query = AuditLog.find_all()
    total = await query.count()
    items = await query.sort(-AuditLog.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return {
        "success": True,
        "items": [item.model_dump(mode="json") for item in items],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/overview")
async def overview(_: User = Depends(require_permission("system:read"))):
    return {
        "success": True,
        "users": {
            "total": await User.count(),
            "customers": await User.find(User.role_name == RoleName.CUSTOMER).count(),
            "staff": await User.find(User.role_name == RoleName.STAFF).count(),
            "admins": await User.find(User.role_name == RoleName.ADMIN).count(),
        },
        "sessions": {
            "active": await UserSession.find(
                UserSession.revoked_at == None,  # noqa: E711
                UserSession.expires_at > utc_now(),
            ).count()
        },
    }


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(
    session_id: str,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
):
    session = await UserSession.find_one(UserSession.session_id == session_id)
    if session is None:
        raise NotFoundError("Session not found.")
    await revoke_user_session(session_id, reason="admin_revoked")
    await record_audit("admin.session_revoked", actor_user_id=str(admin.id), target_type="session",
                       target_id=session_id, ip_address=client.ip_address)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
