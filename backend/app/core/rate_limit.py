from fastapi import HTTPException, Request
from redis.exceptions import RedisError
from app.core.config import settings
from app.core.redis import connect_redis


async def enforce_rate_limit(request: Request, *, bucket: str, limit: int | None = None, window_seconds: int | None = None) -> None:
    limit = limit or settings.api_rate_limit_per_minute
    window_seconds = window_seconds or 60
    forwarded = request.headers.get("x-forwarded-for")
    client_host = (forwarded.split(",")[0].strip() if forwarded else None) or (request.client.host if request.client else "unknown")
    key = f"studysearch:ratelimit:{bucket}:{client_host}"
    try:
        redis = await connect_redis()
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, window_seconds)
        if count > limit:
            raise HTTPException(status_code=429, detail="Rate limit exceeded. Please try again shortly.")
    except HTTPException:
        raise
    except RedisError as exc:
        if settings.rate_limit_fail_open:
            return
        raise HTTPException(status_code=503, detail="Rate limiting service unavailable") from exc
    except Exception as exc:
        if settings.rate_limit_fail_open:
            return
        raise HTTPException(status_code=503, detail="Rate limiting service unavailable") from exc
