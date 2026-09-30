from qdrant_client import AsyncQdrantClient

from app.core.config import settings

_qdrant: AsyncQdrantClient | None = None

async def connect_qdrant() -> AsyncQdrantClient:
    global _qdrant
    if _qdrant is None:
        _qdrant = AsyncQdrantClient(url=settings.qdrant_url)
    await _qdrant.get_collections()
    return _qdrant

async def close_qdrant() -> None:
    global _qdrant
    if _qdrant is not None:
        await _qdrant.close()
        _qdrant = None
