from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.exceptions import AuthenticationError, PermissionDeniedError
from app.core.permissions import has_permission
from app.core.rate_limit import get_client_ip
from app.core.security import decode_token
from app.models.auth import RoleName, User
from app.services.auth.context import ClientInfo
from app.services.auth.sessions import get_active_session

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    user: User
    session_id: str


def client_info(request: Request) -> ClientInfo:
    return ClientInfo(ip_address=get_client_ip(request), user_agent=request.headers.get("user-agent"))


async def get_auth_context(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> AuthContext:
    """Authenticate the bearer token against a live session.

    Accepts accounts that still have to change their password, so only use it directly on the
    endpoints that such an account needs (profile, password change, sign-out).
    """
    if credentials is None:
        raise AuthenticationError("Authentication required.", code="not_authenticated")
    try:
        payload = decode_token(credentials.credentials, "access")
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token expired.", code="token_expired") from exc
    except jwt.PyJWTError as exc:
        raise AuthenticationError("Invalid access token.", code="token_invalid") from exc

    session = await get_active_session(payload["sid"], payload["sub"])
    user = await User.get(payload["sub"]) if session else None
    if session is None or user is None or not user.is_active:
        raise AuthenticationError("Your session has expired. Please sign in again.", code="session_expired")
    return AuthContext(user=user, session_id=session.session_id)


async def current_user(context: Annotated[AuthContext, Depends(get_auth_context)]) -> User:
    if context.user.must_change_password:
        raise PermissionDeniedError(
            "You must change your password before continuing.", code="password_change_required"
        )
    return context.user


def require_permission(permission: str):
    async def dependency(user: Annotated[User, Depends(current_user)]) -> User:
        if not has_permission(user.role_name, permission):
            raise PermissionDeniedError("You do not have permission to perform this action.")
        return user
    return dependency


def require_roles(*roles: RoleName):
    async def dependency(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role_name not in roles:
            raise PermissionDeniedError("You do not have access to this resource.", code="insufficient_role")
        return user
    return dependency
