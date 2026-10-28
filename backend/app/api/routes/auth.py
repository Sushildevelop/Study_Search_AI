from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from fastapi.responses import JSONResponse

from app.api.dependencies import AuthContext, client_info, get_auth_context
from app.core.config import settings
from app.core.exceptions import AuthenticationError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.models.auth import OtpPurpose, User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ChangePasswordResponse,
    EmailRequest,
    LoginRequest,
    MessageResponse,
    OtpSendRequest,
    PasswordResetCodeRequest,
    PasswordResetRequest,
    PasswordResetTokenResponse,
    RegisterRequest,
    RegisterResponse,
    SessionResponse,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.audit import record_audit
from app.services.auth import accounts, sessions
from app.services.auth.context import ClientInfo
from app.services.auth.sessions import IssuedTokens

router = APIRouter(prefix="/auth", tags=["Auth"])

Client = Annotated[ClientInfo, Depends(client_info)]
Auth = Annotated[AuthContext, Depends(get_auth_context)]
RefreshCookie = Annotated[str | None, Cookie(alias=settings.auth_cookie_name)]

CODE_SENT_MESSAGE = "If an eligible account exists for this email, a code has been sent."


def _set_refresh_cookie(response: Response, tokens: IssuedTokens) -> None:
    response.set_cookie(
        settings.auth_cookie_name,
        tokens.refresh_token,
        max_age=settings.jwt_refresh_expire_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path=settings.auth_cookie_path,
        domain=settings.auth_cookie_domain,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        settings.auth_cookie_name,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path=settings.auth_cookie_path,
        domain=settings.auth_cookie_domain,
    )


def _auth_response(response: Response, user: User, tokens: IssuedTokens) -> AuthResponse:
    _set_refresh_cookie(response, tokens)
    response.headers["Cache-Control"] = "no-store"
    return AuthResponse(access_token=tokens.access_token, expires_in=tokens.expires_in, user=UserResponse.from_user(user))


async def _limit(request: Request, bucket: str, *, email: str | None = None, per_minute: int | None = None) -> None:
    limit = per_minute or settings.auth_rate_limit_per_minute
    await enforce_rate_limit(request, bucket=bucket, limit=limit)
    if email:
        await enforce_rate_limit(request, bucket=f"{bucket}-email", limit=limit, identifier=email)


# --- Sign-up and verification -------------------------------------------------------------------


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(data: RegisterRequest, request: Request, client: Client) -> RegisterResponse:
    await _limit(request, "auth-register")
    user = await accounts.register(data, client)
    return RegisterResponse(message="Account created. Enter the code we emailed you to verify your address.", email=user.email)


@router.post("/email/verify", response_model=AuthResponse)
async def verify_email(data: VerifyEmailRequest, request: Request, response: Response, client: Client) -> AuthResponse:
    await _limit(request, "auth-verify", email=data.email)
    user, tokens = await accounts.verify_email(data, client)
    return _auth_response(response, user, tokens)


@router.post("/otp/send", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
async def send_otp(data: OtpSendRequest, request: Request) -> MessageResponse:
    await _limit(request, "auth-otp", email=data.email, per_minute=5)
    await accounts.send_code(data.email, data.purpose)
    return MessageResponse(message=CODE_SENT_MESSAGE)


# --- Sign-in and session lifecycle --------------------------------------------------------------


@router.post("/login", response_model=AuthResponse)
async def login(data: LoginRequest, request: Request, response: Response, client: Client) -> AuthResponse:
    await _limit(request, "auth-login", email=data.email)
    user, tokens = await accounts.login(data, client)
    return _auth_response(response, user, tokens)


@router.post("/refresh", response_model=AuthResponse)
async def refresh(request: Request, response: Response, client: Client, refresh_token: RefreshCookie = None) -> AuthResponse:
    await _limit(request, "auth-refresh", per_minute=settings.auth_rate_limit_per_minute * 6)
    if not refresh_token:
        raise AuthenticationError("You are not signed in.", code="not_authenticated")
    try:
        user, tokens = await sessions.rotate_session(refresh_token, client)
    except AuthenticationError as exc:
        if exc.code != "session_expired":
            raise
        # A dead session's cookie is useless; drop it so the browser stops sending it.
        expired = JSONResponse(status_code=exc.status_code, content={"detail": exc.detail, "code": exc.code})
        _clear_refresh_cookie(expired)
        return expired
    return _auth_response(response, user, tokens)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(client: Client, refresh_token: RefreshCookie = None) -> Response:
    if refresh_token:
        user_id = await sessions.revoke_session_by_refresh_token(refresh_token)
        if user_id:
            await record_audit("auth.logout", actor_user_id=user_id, ip_address=client.ip_address)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response)
    return response


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
async def logout_all(auth: Auth, client: Client) -> Response:
    await sessions.revoke_user_sessions(str(auth.user.id), reason="logout_all")
    await record_audit("auth.logout_all", actor_user_id=str(auth.user.id), ip_address=client.ip_address)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response)
    return response


@router.get("/me", response_model=UserResponse)
async def me(auth: Auth) -> UserResponse:
    return UserResponse.from_user(auth.user)


@router.get("/sessions", response_model=list[SessionResponse])
async def list_sessions(auth: Auth) -> list[SessionResponse]:
    items = await sessions.list_active_sessions(str(auth.user.id))
    return [
        SessionResponse(
            id=item.session_id,
            user_agent=item.user_agent,
            ip_address=item.ip_address,
            created_at=item.created_at,
            last_used_at=item.last_used_at,
            expires_at=item.expires_at,
            current=item.session_id == auth.session_id,
        )
        for item in items
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(session_id: str, auth: Auth, client: Client) -> Response:
    session = await sessions.get_active_session(session_id, str(auth.user.id))
    if session is None:
        raise NotFoundError("Session not found.")
    await sessions.revoke_session(session_id, reason="user_revoked")
    await record_audit("auth.session_revoked", actor_user_id=str(auth.user.id), target_type="session",
                       target_id=session_id, ip_address=client.ip_address)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Passwords ----------------------------------------------------------------------------------


@router.post("/password/forgot", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(data: EmailRequest, request: Request) -> MessageResponse:
    await _limit(request, "auth-otp", email=data.email, per_minute=5)
    await accounts.send_code(data.email, OtpPurpose.PASSWORD_RESET)
    return MessageResponse(message=CODE_SENT_MESSAGE)


@router.post("/password/verify-code", response_model=PasswordResetTokenResponse)
async def verify_password_reset_code(data: PasswordResetCodeRequest, request: Request, client: Client) -> PasswordResetTokenResponse:
    await _limit(request, "auth-verify", email=data.email)
    token = await accounts.create_password_reset_token(data, client)
    return PasswordResetTokenResponse(reset_token=token, expires_in=settings.password_reset_token_expire_minutes * 60)


@router.post("/password/reset", response_model=MessageResponse)
async def reset_password(data: PasswordResetRequest, request: Request, client: Client) -> MessageResponse:
    await _limit(request, "auth-reset")
    await accounts.reset_password(data, client)
    return MessageResponse(message="Your password has been reset. Please sign in with your new password.")


@router.post("/password/change", response_model=ChangePasswordResponse)
async def change_password(data: ChangePasswordRequest, request: Request, auth: Auth, client: Client) -> ChangePasswordResponse:
    await _limit(request, "auth-change-password", email=auth.user.email)
    user = await accounts.change_password(auth.user, data, auth.session_id, client)
    return ChangePasswordResponse(message="Password updated. Other devices have been signed out.", user=UserResponse.from_user(user))
