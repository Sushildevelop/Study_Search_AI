"""Device sessions and rotating refresh tokens.

Each sign-in creates a ``UserSession``. Every refresh consumes the presented refresh token and issues a
new one for the same session. Presenting an already-consumed token again means it leaked, so the whole
session is revoked (after a short grace window that tolerates two tabs refreshing at the same moment).
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import uuid4

import jwt

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import AuthenticationError
from app.core.security import create_access_token, create_refresh_token, decode_token, hash_token
from app.models.auth import RefreshToken, User, UserSession
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo

REFRESH_REUSE_GRACE = timedelta(seconds=20)
_USER_AGENT_MAX_LENGTH = 512


@dataclass(frozen=True)
class IssuedTokens:
    access_token: str
    refresh_token: str
    refresh_expires_at: datetime
    session_id: str

    @property
    def expires_in(self) -> int:
        return settings.jwt_access_expire_minutes * 60


def _session_expired() -> AuthenticationError:
    return AuthenticationError("Your session has expired. Please sign in again.", code="session_expired")


async def _store_refresh_token(user: User, session_id: str) -> tuple[str, datetime]:
    token, expires_at = create_refresh_token(str(user.id), session_id)
    await RefreshToken(
        session_id=session_id, user_id=str(user.id), token_hash=hash_token(token), expires_at=expires_at
    ).insert()
    return token, expires_at


async def create_session(user: User, client: ClientInfo) -> IssuedTokens:
    session_id = uuid4().hex
    refresh_token, expires_at = await _store_refresh_token(user, session_id)
    await UserSession(
        session_id=session_id,
        user_id=str(user.id),
        user_agent=(client.user_agent or "")[:_USER_AGENT_MAX_LENGTH] or None,
        ip_address=client.ip_address,
        expires_at=expires_at,
    ).insert()
    return IssuedTokens(
        access_token=create_access_token(str(user.id), user.role_name.value, session_id),
        refresh_token=refresh_token,
        refresh_expires_at=expires_at,
        session_id=session_id,
    )


async def rotate_session(raw_refresh_token: str, client: ClientInfo) -> tuple[User, IssuedTokens]:
    try:
        payload = decode_token(raw_refresh_token, "refresh")
    except jwt.PyJWTError as exc:
        raise _session_expired() from exc

    token = await RefreshToken.find_one(RefreshToken.token_hash == hash_token(raw_refresh_token))
    if token is None or token.session_id != payload["sid"]:
        raise _session_expired()

    now = utc_now()
    if token.used_at is not None:
        await _handle_reused_token(token, now, client)

    session = await UserSession.find_one(UserSession.session_id == token.session_id)
    if session is None or not session.is_active or as_utc(token.expires_at) <= now:
        raise _session_expired()

    user = await User.get(token.user_id)
    if user is None or not user.is_active:
        await revoke_session(token.session_id, reason="user_unavailable")
        raise _session_expired()

    # Consume atomically: of two concurrent refreshes with the same token, exactly one wins.
    consumed = await RefreshToken.find_one(RefreshToken.id == token.id, RefreshToken.used_at == None).update(  # noqa: E711
        {"$set": {"used_at": now}}
    )
    if consumed.modified_count == 0:
        raise AuthenticationError("Session refresh already in progress. Please retry.", code="refresh_conflict")

    refresh_token, expires_at = await _store_refresh_token(user, session.session_id)
    # Keep only the token just consumed (for reuse detection) and the new one.
    await RefreshToken.find(
        RefreshToken.session_id == session.session_id,
        RefreshToken.used_at != None,  # noqa: E711
        RefreshToken.id != token.id,
    ).delete()
    session.expires_at = expires_at
    session.last_used_at = now
    session.ip_address = client.ip_address or session.ip_address
    await session.save()

    return user, IssuedTokens(
        access_token=create_access_token(str(user.id), user.role_name.value, session.session_id),
        refresh_token=refresh_token,
        refresh_expires_at=expires_at,
        session_id=session.session_id,
    )


async def _handle_reused_token(token: RefreshToken, now: datetime, client: ClientInfo) -> None:
    if now - as_utc(token.used_at) <= REFRESH_REUSE_GRACE:
        # Most likely a parallel refresh from another tab; the browser already holds the newer cookie.
        raise AuthenticationError("Session refresh already in progress. Please retry.", code="refresh_conflict")
    await revoke_session(token.session_id, reason="refresh_token_reuse")
    await record_audit(
        "auth.refresh_token_reuse",
        actor_user_id=token.user_id,
        target_type="session",
        target_id=token.session_id,
        ip_address=client.ip_address,
    )
    raise _session_expired()


async def revoke_session(session_id: str, *, reason: str) -> None:
    await UserSession.find(UserSession.session_id == session_id, UserSession.revoked_at == None).update(  # noqa: E711
        {"$set": {"revoked_at": utc_now(), "revoke_reason": reason}}
    )
    await RefreshToken.find(RefreshToken.session_id == session_id).delete()


async def revoke_session_by_refresh_token(raw_refresh_token: str) -> str | None:
    """Sign-out: revoke the session the cookie belongs to. Returns the user id, if any."""
    token = await RefreshToken.find_one(RefreshToken.token_hash == hash_token(raw_refresh_token))
    if token is None:
        return None
    await revoke_session(token.session_id, reason="logout")
    return token.user_id


async def revoke_user_sessions(user_id: str, *, reason: str, except_session_id: str | None = None) -> None:
    filters = [UserSession.user_id == user_id, UserSession.revoked_at == None]  # noqa: E711
    if except_session_id:
        filters.append(UserSession.session_id != except_session_id)
    sessions = await UserSession.find(*filters).to_list()
    if not sessions:
        return
    session_ids = [session.session_id for session in sessions]
    await UserSession.find({"session_id": {"$in": session_ids}}).update(
        {"$set": {"revoked_at": utc_now(), "revoke_reason": reason}}
    )
    await RefreshToken.find({"session_id": {"$in": session_ids}}).delete()


async def list_active_sessions(user_id: str) -> list[UserSession]:
    sessions = await UserSession.find(
        UserSession.user_id == user_id,
        UserSession.revoked_at == None,  # noqa: E711
        UserSession.expires_at > utc_now(),
    ).sort(-UserSession.last_used_at).to_list()
    return sessions


async def get_active_session(session_id: str, user_id: str) -> UserSession | None:
    session = await UserSession.find_one(UserSession.session_id == session_id, UserSession.user_id == user_id)
    return session if session and session.is_active else None
