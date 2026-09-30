from redis.asyncio import Redis
from redis.asyncio.connection import ConnectionPool

from app.core.config import settings

_redis: Redis | None = None

async def connect_redis() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis(connection_pool=ConnectionPool.from_url(settings.redis_url, decode_responses=True, max_connections=settings.redis_max_connections, health_check_interval=30, socket_connect_timeout=5, socket_timeout=5, retry_on_timeout=True))
    await _redis.ping()
    return _redis

async def close_redis() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None
