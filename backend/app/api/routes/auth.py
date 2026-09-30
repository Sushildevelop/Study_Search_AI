from typing import Annotated
from fastapi import APIRouter, Cookie, Depends, Response
from app.core.config import settings
from app.core.rate_limit import enforce_rate_limit
from app.models.auth import User
from app.schemas.auth import AuthResponse, LoginRequest, RefreshResponse, RegisterRequest, UserResponse
from app.services.auth import login, register, revoke_refresh_token, rotate_refresh_token
from fastapi import Request

router = APIRouter(prefix="/auth", tags=["Auth"])

def _user_response(user: User) -> UserResponse:
    return UserResponse(id=str(user.id), email=user.email, full_name=user.full_name, role=user.role_name, status=user.status, email_verified=user.email_verified, language=user.language)

def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie("refresh_token", token, max_age=settings.jwt_refresh_expire_days * 86400, httponly=True, secure=settings.app_env == "production", samesite="strict", path="/api/v1/auth")

@router.post("/register", response_model=AuthResponse, status_code=201)
async def register_user(data: RegisterRequest, response: Response, request: Request):
    await enforce_rate_limit(request, bucket="auth-register", limit=settings.auth_rate_limit_per_minute)
    user, access, refresh, expires_in = await register(data)
    _set_cookie(response, refresh)
    return AuthResponse(access_token=access, expires_in=expires_in, user=_user_response(user))

@router.post("/login", response_model=AuthResponse)
async def login_user(data: LoginRequest, response: Response, request: Request):
    await enforce_rate_limit(request, bucket="auth-login", limit=settings.auth_rate_limit_per_minute)
    user, access, refresh, expires_in = await login(data)
    _set_cookie(response, refresh)
    return AuthResponse(access_token=access, expires_in=expires_in, user=_user_response(user))

@router.post("/refresh", response_model=RefreshResponse)
async def refresh(response: Response, request: Request, refresh_token: Annotated[str | None, Cookie()] = None):
    await enforce_rate_limit(request, bucket="auth-refresh", limit=settings.auth_rate_limit_per_minute)
    if not refresh_token:
        from fastapi import HTTPException
        raise HTTPException(status_code=401, detail="Refresh token required")
    _, access, new_refresh, expires_in = await rotate_refresh_token(refresh_token)
    _set_cookie(response, new_refresh)
    return RefreshResponse(access_token=access, expires_in=expires_in)

@router.post("/logout", status_code=204)
async def logout(response: Response, refresh_token: Annotated[str | None, Cookie()] = None):
    if refresh_token:
        await revoke_refresh_token(refresh_token)
    response.delete_cookie("refresh_token", path="/api/v1/auth")
