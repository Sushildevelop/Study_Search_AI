"""Qdrant access for NCERT chunk vectors.

MongoDB is the source of truth for chunks; Qdrant holds one point per searchable (child) chunk whose id is
derived from the chunk id, so writes are idempotent upserts and a document can always be rebuilt from Mongo.
"""

import logging

from qdrant_client import AsyncQdrantClient, models

from app.core.config import settings

logger = logging.getLogger(__name__)

UPSERT_BATCH_SIZE = 128

# Payload fields used in retrieval filters; indexing them keeps filtered search fast as the corpus grows.
_PAYLOAD_INDEXES: dict[str, models.PayloadSchemaType] = {
    "status": models.PayloadSchemaType.KEYWORD,
    "chunk_type": models.PayloadSchemaType.KEYWORD,
    "document_id": models.PayloadSchemaType.KEYWORD,
    "book_id": models.PayloadSchemaType.KEYWORD,
    "chapter_id": models.PayloadSchemaType.KEYWORD,
    "subject": models.PayloadSchemaType.KEYWORD,
    "language": models.PayloadSchemaType.KEYWORD,
    "class_level": models.PayloadSchemaType.INTEGER,
}


class EmbeddingDimensionMismatch(RuntimeError):
    """The collection was built with another embedding model; mixing vectors would corrupt search."""


def _match(key: str, value: str | int) -> models.FieldCondition:
    return models.FieldCondition(key=key, match=models.MatchValue(value=value))


class QdrantIndex:
    def __init__(self, client: AsyncQdrantClient, collection: str | None = None):
        self.client = client
        self.collection = collection or settings.qdrant_collection

    async def ensure_collection(self, vector_size: int) -> None:
        if await self.client.collection_exists(self.collection):
            info = await self.client.get_collection(self.collection)
            vectors = info.config.params.vectors
            existing = vectors.size if isinstance(vectors, models.VectorParams) else None
            if existing is not None and existing != vector_size:
                raise EmbeddingDimensionMismatch(
                    f"Collection {self.collection!r} holds {existing}-dimension vectors but the embedding model "
                    f"returns {vector_size}. Point QDRANT_COLLECTION at a new collection and re-ingest."
                )
        else:
            await self.client.create_collection(
                collection_name=self.collection,
                vectors_config=models.VectorParams(size=vector_size, distance=models.Distance.COSINE),
            )
        await self._ensure_payload_indexes()

    async def _ensure_payload_indexes(self) -> None:
        # Creating an index that already exists is a no-op in Qdrant, so this is safe on every ingestion.
        for field, schema in _PAYLOAD_INDEXES.items():
            try:
                await self.client.create_payload_index(self.collection, field_name=field, field_schema=schema, wait=True)
            except Exception:
                logger.warning("Could not create Qdrant payload index on %s", field, exc_info=True)

    async def upsert_chunks(self, points: list[models.PointStruct]) -> None:
        for start in range(0, len(points), UPSERT_BATCH_SIZE):
            await self.client.upsert(collection_name=self.collection, points=points[start:start + UPSERT_BATCH_SIZE], wait=True)

    async def delete_document_chunks(self, document_id: str) -> None:
        if not await self.client.collection_exists(self.collection):
            return
        await self.client.delete(
            collection_name=self.collection,
            points_selector=models.FilterSelector(filter=models.Filter(must=[_match("document_id", document_id)])),
            wait=True,
        )

    async def count_document_chunks(self, document_id: str) -> int:
        result = await self.client.count(
            collection_name=self.collection,
            count_filter=models.Filter(must=[_match("document_id", document_id)]),
            exact=True,
        )
        return result.count

    async def set_status(self, status: str, *, document_ids: list[str]) -> None:
        """Publish or hide the given documents' vectors (payload ``status``, which every search filters on)."""
        if not document_ids or not await self.client.collection_exists(self.collection):
            return
        await self.client.set_payload(
            collection_name=self.collection,
            payload={"status": status},
            points=models.Filter(must=[models.FieldCondition(key="document_id", match=models.MatchAny(any=document_ids))]),
            wait=True,
        )
