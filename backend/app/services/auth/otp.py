"""Email one-time codes for verification and password reset."""

from datetime import timedelta

from beanie import UpdateResponse

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import InvalidRequestError
from app.core.security import generate_otp, hash_otp, verify_otp
from app.models.auth import OneTimeCode, OtpPurpose, User


def _attempts_exceeded() -> InvalidRequestError:
    return InvalidRequestError("Too many incorrect attempts. Please request a new code.", code="otp_attempts_exceeded")


async def issue_code(user: User, purpose: OtpPurpose) -> str | None:
    """Create a fresh code and invalidate older ones. Returns ``None`` while throttled.

    Throttling is silent on purpose: public endpoints must answer identically whether or not an
    account exists, so callers never surface it as an error.
    """
    user_id = str(user.id)
    now = utc_now()
    latest = await OneTimeCode.find(
        OneTimeCode.user_id == user_id, OneTimeCode.purpose == purpose
    ).sort(-OneTimeCode.created_at).first_or_none()
    if latest and now - as_utc(latest.created_at) < timedelta(seconds=settings.otp_resend_cooldown_seconds):
        return None
    sent_last_hour = await OneTimeCode.find(
        OneTimeCode.user_id == user_id,
        OneTimeCode.purpose == purpose,
        OneTimeCode.created_at >= now - timedelta(hours=1),
    ).count()
    if sent_last_hour >= settings.otp_max_per_hour:
        return None

    await OneTimeCode.find(
        OneTimeCode.user_id == user_id, OneTimeCode.purpose == purpose, OneTimeCode.consumed_at == None  # noqa: E711
    ).update({"$set": {"consumed_at": now}})
    code = generate_otp()
    await OneTimeCode(
        user_id=user_id,
        purpose=purpose,
        code_hash=hash_otp(code, purpose=purpose.value, subject=user_id),
        expires_at=now + timedelta(minutes=settings.otp_expire_minutes),
    ).insert()
    return code


async def consume_code(user: User, purpose: OtpPurpose, code: str) -> None:
    """Verify ``code`` and mark it used, or raise an ``InvalidRequestError`` explaining why not."""
    user_id = str(user.id)
    now = utc_now()
    record = await OneTimeCode.find(
        OneTimeCode.user_id == user_id, OneTimeCode.purpose == purpose, OneTimeCode.consumed_at == None  # noqa: E711
    ).sort(-OneTimeCode.created_at).first_or_none()
    if record is None or as_utc(record.expires_at) <= now:
        raise InvalidRequestError("This code has expired. Please request a new one.", code="otp_expired")

    # Reserve an attempt atomically before checking, so parallel guesses cannot exceed the limit.
    reserved = await OneTimeCode.find_one(
        OneTimeCode.id == record.id,
        OneTimeCode.consumed_at == None,  # noqa: E711
        OneTimeCode.attempts < settings.otp_max_attempts,
    ).update({"$inc": {"attempts": 1}}, response_type=UpdateResponse.NEW_DOCUMENT)
    if reserved is None:
        raise _attempts_exceeded()

    if not verify_otp(code, record.code_hash, purpose=purpose.value, subject=user_id):
        remaining = settings.otp_max_attempts - reserved.attempts
        if remaining <= 0:
            raise _attempts_exceeded()
        noun = "attempt" if remaining == 1 else "attempts"
        raise InvalidRequestError(f"Incorrect code. {remaining} {noun} left.", code="invalid_otp")

    consumed = await OneTimeCode.find_one(
        OneTimeCode.id == record.id, OneTimeCode.consumed_at == None  # noqa: E711
    ).update({"$set": {"consumed_at": now}})
    if consumed.modified_count == 0:
        raise InvalidRequestError("This code has already been used. Please request a new one.", code="otp_expired")
