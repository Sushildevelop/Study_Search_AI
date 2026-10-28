from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import AuthContext, current_user, get_auth_context
from app.models.auth import User
from app.schemas.auth import ProfileUpdateRequest, UserResponse
from app.services.auth import accounts

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserResponse)
async def me(auth: Annotated[AuthContext, Depends(get_auth_context)]) -> UserResponse:
    return UserResponse.from_user(auth.user)


@router.patch("/me", response_model=UserResponse)
async def update_me(data: ProfileUpdateRequest, user: Annotated[User, Depends(current_user)]) -> UserResponse:
    return UserResponse.from_user(await accounts.update_profile(user, data))
