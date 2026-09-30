from datetime import datetime, timezone
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token, hash_password, hash_token, verify_password
from app.models.auth import RefreshTokenSession, RoleName, User, UserSession
from app.schemas.auth import LoginRequest, RegisterRequest


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def register(data: RegisterRequest):
    email = data.email.lower()
    if await User.find_one(User.email == email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
    user = User(email=email, password_hash=hash_password(data.password), full_name=data.full_name.strip(), role_name=RoleName.CUSTOMER)
    await user.insert()
    return await _issue_session(user)


async def login(data: LoginRequest):
    user = await User.find_one(User.email == data.email.lower())
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if user.status.value != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is not active")
    return await _issue_session(user)


async def _issue_session(user: User):
    session_id, family_id = str(uuid4()), str(uuid4())
    refresh, expires_at = create_refresh_token(str(user.id), session_id, family_id)
    await UserSession(session_id=session_id, user_id=str(user.id), expires_at=expires_at).insert()
    await RefreshTokenSession(
        session_id=session_id, token_family_id=family_id, user_id=str(user.id),
        token_hash=hash_token(refresh), expires_at=expires_at
    ).insert()
    access = create_access_token(str(user.id), user.role_name.value, session_id)
    return user, access, refresh, settings.jwt_access_expire_minutes * 60


async def rotate_refresh_token(refresh_token: str):
    from app.core.security import decode_token
    try:
        payload = decode_token(refresh_token, "refresh")
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid refresh token") from exc
    session = await RefreshTokenSession.find_one(
        RefreshTokenSession.session_id == payload.get("sid"),
        RefreshTokenSession.token_hash == hash_token(refresh_token),
    )
    if not session or session.expires_at <= _now():
        raise HTTPException(status_code=401, detail="Refresh token revoked or expired")
    if session.revoked_at:
        await RefreshTokenSession.find(RefreshTokenSession.token_family_id == session.token_family_id).update({"$set": {"revoked_at": _now()}})
        await UserSession.find(UserSession.user_id == session.user_id).update({"$set": {"revoked_at": _now()}})
        raise HTTPException(status_code=401, detail="Refresh token reuse detected")
    user = await User.get(session.user_id)
    if not user or user.status.value != "active":
        raise HTTPException(status_code=401, detail="User is unavailable")
    session.revoked_at = _now()
    new_session_id = str(uuid4())
    new_refresh, expires_at = create_refresh_token(str(user.id), new_session_id, session.token_family_id)
    session.replaced_by_hash = hash_token(new_refresh)
    await session.save()
    await RefreshTokenSession(
        session_id=new_session_id, token_family_id=session.token_family_id,
        user_id=str(user.id), token_hash=hash_token(new_refresh), expires_at=expires_at
    ).insert()
    return user, create_access_token(str(user.id), user.role_name.value, new_session_id), new_refresh, settings.jwt_access_expire_minutes * 60


async def revoke_refresh_token(refresh_token: str) -> None:
    from app.core.security import decode_token
    try:
        payload = decode_token(refresh_token, "refresh")
    except Exception:
        return
    session = await RefreshTokenSession.find_one(
        RefreshTokenSession.session_id == payload.get("sid"),
        RefreshTokenSession.token_hash == hash_token(refresh_token),
    )
    if session and not session.revoked_at:
        session.revoked_at = _now()
        await session.save()
