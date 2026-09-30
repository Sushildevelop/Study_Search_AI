from fastapi import APIRouter, Depends

from app.api.dependencies import current_user
from app.models.auth import User
from app.schemas.auth import UserResponse

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(current_user)) -> UserResponse:
    return UserResponse(
        id=str(user.id), email=user.email, full_name=user.full_name,
        role=user.role_name, status=user.status, email_verified=user.email_verified, language=user.language,
    )
