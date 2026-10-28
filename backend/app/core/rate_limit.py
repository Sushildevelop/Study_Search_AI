from hashlib import sha256
import logging

from fastapi import Request

from app.core.config import settings
from app.core.exceptions import ServiceUnavailableError, TooManyRequestsError
from app.core.redis import connect_redis

logger = logging.getLogger(__name__)

DEFAULT_WINDOW_SECONDS = 60


def get_client_ip(request: Request) -> str:
    # Forwarding headers are client-controlled unless a trusted proxy (nginx) sets them.
    if settings.trust_proxy_headers:
        real_ip = request.headers.get("x-real-ip")
        if real_ip:
            return real_ip.strip()
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            # The proxy appends the address it saw; earlier entries are whatever the client sent.
            return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


async def enforce_rate_limit(
    request: Request,
    *,
    bucket: str,
    limit: int | None = None,
    window_seconds: int | None = None,
    identifier: str | None = None,
) -> None:
    """Fixed-window limiter keyed by client IP, or by ``identifier`` (e.g. an email) when given.

    Raises ``TooManyRequestsError`` (429 with ``Retry-After``) over the limit, and ``ServiceUnavailableError``
    (503) when Redis is unreachable unless ``RATE_LIMIT_FAIL_OPEN`` is set.
    """
    limit = limit or settings.api_rate_limit_per_minute
    window_seconds = window_seconds or DEFAULT_WINDOW_SECONDS
    subject = sha256(identifier.encode("utf-8")).hexdigest() if identifier else get_client_ip(request)
    key = f"studysearch:ratelimit:{bucket}:{subject}"
    try:
        redis = await connect_redis()
        # INCR and EXPIRE in one transaction: a crash between them would leave a key that never expires and
        # block the client for good. NX keeps the window fixed instead of extending it on every request.
        async with redis.pipeline(transaction=True) as pipe:
            count, _ = await pipe.incr(key).expire(key, window_seconds, nx=True).execute()
    except Exception as exc:
        if settings.rate_limit_fail_open:
            logger.warning("Rate limiter unavailable, allowing request: %s", exc)
            return
        raise ServiceUnavailableError("Rate limiting service unavailable.", code="rate_limit_unavailable") from exc
    if count > limit:
        raise TooManyRequestsError(
            "Rate limit exceeded. Please try again shortly.",
            code="rate_limited",
            headers={"Retry-After": str(window_seconds)},
        )
