from fastapi import APIRouter, Depends

from app.api.dependencies import require_roles
from app.models.auth import RoleName, User

router = APIRouter(prefix="/staff", tags=["Staff"])


@router.get("/access-check")
async def access_check(user: User = Depends(require_roles(RoleName.STAFF, RoleName.ADMIN))) -> dict[str, object]:
    return {"success": True, "role": user.role_name}
