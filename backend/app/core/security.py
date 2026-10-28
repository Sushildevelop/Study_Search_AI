"""Cryptographic primitives: password hashing, JWTs, opaque tokens and one-time codes."""

from datetime import datetime, timedelta
from hashlib import sha256
import hmac
import secrets
import string
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.clock import utc_now
from app.core.config import settings

JWT_ALGORITHM = "HS256"
_password_hasher = PasswordHasher()
# Verified against when an account does not exist, so response time does not reveal registered emails.
_DUMMY_PASSWORD_HASH = _password_hasher.hash(secrets.token_urlsafe(24))


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def simulate_password_check(password: str) -> None:
    verify_password(password, _DUMMY_PASSWORD_HASH)


def generate_temporary_password(length: int = 16) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*-_"
    while True:
        candidate = "".join(secrets.choice(alphabet) for _ in range(length))
        if (
            any(c.islower() for c in candidate)
            and any(c.isupper() for c in candidate)
            and any(c.isdigit() for c in candidate)
            and any(not c.isalnum() for c in candidate)
        ):
            return candidate


def generate_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def generate_otp(length: int | None = None) -> str:
    return "".join(secrets.choice(string.digits) for _ in range(length or settings.otp_length))


def _otp_digest(code: str, *, purpose: str, subject: str) -> str:
    # Keyed hash: a short numeric code is trivially brute-forced offline if stored as a plain SHA-256.
    message = f"{purpose}:{subject}:{code}".encode("utf-8")
    return hmac.new(settings.jwt_secret.encode("utf-8"), message, sha256).hexdigest()


def hash_otp(code: str, *, purpose: str, subject: str) -> str:
    return _otp_digest(code, purpose=purpose, subject=subject)


def verify_otp(code: str, code_hash: str, *, purpose: str, subject: str) -> bool:
    return hmac.compare_digest(_otp_digest(code, purpose=purpose, subject=subject), code_hash)


def create_access_token(user_id: str, role: str, session_id: str) -> str:
    now = utc_now()
    expires = now + timedelta(minutes=settings.jwt_access_expire_minutes)
    payload = {
        "sub": user_id,
        "role": role,
        "sid": session_id,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "jti": str(uuid4()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str, session_id: str) -> tuple[str, datetime]:
    now = utc_now()
    expires = now + timedelta(days=settings.jwt_refresh_expire_days)
    payload = {
        "sub": user_id,
        "sid": session_id,
        "type": "refresh",
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "jti": str(uuid4()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM), expires


def decode_token(token: str, expected_type: str) -> dict:
    payload = jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "sid", "type", "iat", "exp", "jti"]},
    )
    if payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("invalid token type")
    return payload
