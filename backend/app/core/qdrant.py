from qdrant_client import AsyncQdrantClient

from app.core.config import settings

_qdrant: AsyncQdrantClient | None = None


async def connect_qdrant() -> AsyncQdrantClient:
    """Shared client, verified once on creation so retrieval does not list collections on every query."""
    global _qdrant
    if _qdrant is None:
        client = AsyncQdrantClient(url=settings.qdrant_url, timeout=settings.qdrant_timeout_seconds, check_compatibility=False)
        await client.get_collections()
        _qdrant = client
    return _qdrant


async def ping_qdrant() -> None:
    """Readiness check: a real round trip to Qdrant."""
    await (await connect_qdrant()).get_collections()


async def close_qdrant() -> None:
    global _qdrant
    if _qdrant is not None:
        await _qdrant.close()
        _qdrant = None
