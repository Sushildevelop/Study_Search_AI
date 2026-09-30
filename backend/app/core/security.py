from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings

_password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def create_access_token(user_id: str, role: str, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=settings.jwt_access_expire_minutes)
    return jwt.encode({
        "sub": user_id, "role": role, "sid": session_id, "type": "access",
        "iat": int(now.timestamp()), "exp": int(expires.timestamp()), "jti": str(uuid4()),
    }, settings.jwt_secret, algorithm="HS256")


def create_refresh_token(user_id: str, session_id: str, family_id: str) -> tuple[str, datetime]:
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=settings.jwt_refresh_expire_days)
    return jwt.encode({
        "sub": user_id, "sid": session_id, "fid": family_id, "type": "refresh",
        "iat": int(now.timestamp()), "exp": int(expires.timestamp()), "jti": str(uuid4()),
    }, settings.jwt_secret, algorithm="HS256"), expires


def decode_token(token: str, expected_type: str) -> dict:
    payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    if payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("invalid token type")
    return payload
