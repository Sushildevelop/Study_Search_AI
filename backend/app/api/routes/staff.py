from fastapi import APIRouter, Depends

from app.core.permissions import require_permission
from app.models.auth import User

router = APIRouter(prefix="/staff", tags=["Staff"])


@router.get("/access-check")
async def access_check(user: User = Depends(require_permission("reports:read"))) -> dict[str, object]:
    return {"success": True, "role": user.role_name}


@router.get("/users")
async def operational_users(user: User = Depends(require_permission("users:read"))) -> dict[str, object]:
    return {"success": True, "message": "Staff user visibility is permission controlled", "role": user.role_name}
