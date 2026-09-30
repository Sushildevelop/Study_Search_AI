from fastapi import Depends, HTTPException

from app.api.dependencies import current_user
from app.models.auth import RoleName, User

ROLE_PERMISSIONS: dict[RoleName, set[str]] = {
    RoleName.CUSTOMER: {"chat:use", "profile:read", "profile:update"},
    RoleName.STAFF: {"chat:use", "profile:read", "profile:update", "users:read", "content:read", "reports:read"},
    RoleName.ADMIN: {
        "chat:use", "profile:read", "profile:update", "users:read", "users:manage",
        "content:read", "content:manage", "reports:read", "reports:manage",
        "system:read", "system:manage", "roles:manage",
    },
}


def require_permission(permission: str):
    async def dependency(user: User = Depends(current_user)) -> User:
        if permission not in ROLE_PERMISSIONS.get(user.role_name, set()):
            raise HTTPException(status_code=403, detail="Permission denied")
        return user
    return dependency
