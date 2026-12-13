import re
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.dependencies import client_info, require_permission
from app.core.exceptions import NotFoundError
from app.models.auth import AuditLog, RoleName, User, UserSession, UserStatus
from app.schemas.admin import AdminDashboardResponse, AuditLogListResponse, DashboardRange
from app.schemas.auth import UserResponse
from app.schemas.insights import LearnerWorkspaceResponse
from app.schemas.staff import StaffMemberListResponse, StaffWorkspaceResponse
from app.schemas.user_management import (
    StaffCreateRequest,
    StaffCreateResponse,
    UserAdminUpdate,
    UserListResponse,
)
from app.services import users as user_service
from app.services.admin_dashboard import audit_entry, build_dashboard
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.auth.sessions import revoke_session as revoke_user_session
from app.services.learner_workspace import build_learner_workspace
from app.services.staff_workspace import build_staff_workspace, list_staff_members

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


@router.get("/learners/{user_id}/workspace", response_model=LearnerWorkspaceResponse)
async def learner_workspace(
    user_id: str,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
) -> LearnerWorkspaceResponse:
    """A learner's dashboard (streak, activity, topics, recent chats and today's quota), as that learner sees it.

    Admin only. Every view is written to the audit log.
    """
    return await build_learner_workspace(user_id, admin, client)


@router.get("/staff-members", response_model=StaffMemberListResponse)
async def staff_members(
    _: User = Depends(require_permission("users:manage")),
    q: str | None = Query(None, max_length=120),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
) -> StaffMemberListResponse:
    """Staff accounts, newest first, with how many reviews each has done."""
    return await list_staff_members(q=q, page=page, page_size=page_size)


@router.get("/staff-members/{user_id}/workspace", response_model=StaffWorkspaceResponse)
async def staff_workspace(
    user_id: str,
    client: Client,
    admin: User = Depends(require_permission("users:manage")),
) -> StaffWorkspaceResponse:
    """A staff member's review work: stats, 12-week activity, recent reviews and recent actions.

    Admin only. Every view is written to the audit log.
    """
    return await build_staff_workspace(user_id, admin, client)


@router.get("/dashboard", response_model=AdminDashboardResponse)
async def dashboard(
    _: User = Depends(require_permission("system:read")),
    range_key: DashboardRange = Query("30d", alias="range"),
) -> AdminDashboardResponse:
    """Counts, revenue, engagement and daily series for the range, each compared with the range before it."""
    return await build_dashboard(range_key)


@router.get("/audit-logs", response_model=AuditLogListResponse)
async def audit_logs(
    _: User = Depends(require_permission("system:read")),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    action: str | None = Query(None, max_length=80, description="Action, or a prefix such as `billing.`"),
    actor_user_id: str | None = Query(None, max_length=64),
    target_id: str | None = Query(None, max_length=128),
) -> AuditLogListResponse:
    query: dict[str, object] = {}
    if action and action.strip():
        query["action"] = {"$regex": f"^{re.escape(action.strip())}"}
    if actor_user_id:
        query["actor_user_id"] = actor_user_id
    if target_id:
        query["target_id"] = target_id
    finder = AuditLog.find(query)
    total = await finder.count()
    items = await finder.sort(-AuditLog.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    users = await user_service.users_by_id({item.actor_user_id for item in items if item.actor_user_id})
    return AuditLogListResponse(items=[audit_entry(item, users) for item in items], page=page, page_size=page_size,
                                total=total)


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
