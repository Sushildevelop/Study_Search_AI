from redis.asyncio import Redis
from redis.asyncio.connection import ConnectionPool

from app.core.config import settings

_redis: Redis | None = None


async def connect_redis() -> Redis:
    """Shared client. The connection is verified once on creation; afterwards the pool reconnects on its own,
    so hot paths (rate limiting, quotas, caches) do not pay an extra PING per call."""
    global _redis
    if _redis is None:
        client = Redis(
            connection_pool=ConnectionPool.from_url(
                settings.redis_url,
                decode_responses=True,
                max_connections=settings.redis_max_connections,
                health_check_interval=30,
                socket_connect_timeout=5,
                socket_timeout=5,
                retry_on_timeout=True,
            )
        )
        await client.ping()
        _redis = client
    return _redis


async def ping_redis() -> None:
    """Readiness check: a real round trip to Redis."""
    await (await connect_redis()).ping()


async def close_redis() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None
