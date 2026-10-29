from hashlib import sha256
from uuid import UUID

from beanie import PydanticObjectId
from qdrant_client import models

from app.core.qdrant import connect_qdrant
from app.embeddings.service import EmbeddingService, chunk_embedding_text
from app.models.ncert import ChunkType, NCERTChunk
from app.rag.metadata import build_chunk_payload
from app.rag.qdrant_index import QdrantIndex


def point_id(chunk_id: str) -> str:
    """Deterministic Qdrant point id, so re-indexing a chunk overwrites instead of duplicating it."""
    return str(UUID(hex=sha256(chunk_id.encode()).hexdigest()[:32]))


async def index_document_chunks(
    document_id: PydanticObjectId,
    *,
    status: str,
    index: QdrantIndex | None = None,
    embeddings: EmbeddingService | None = None,
) -> int:
    """Embed and upsert the document's child chunks with the given payload status; returns how many.

    Parents are not indexed: they are the context a matched child expands to, fetched from MongoDB.
    """
    chunks = await NCERTChunk.find(
        NCERTChunk.document_id == document_id, NCERTChunk.chunk_type == ChunkType.CHILD
    ).sort(+NCERTChunk.sequence).to_list()
    if not chunks:
        return 0
    service = embeddings or EmbeddingService()
    vectors = await service.embed(
        [chunk_embedding_text(book_name=chunk.book_name, heading_path=chunk.heading_path, content=chunk.content) for chunk in chunks]
    )
    if index is None:
        index = QdrantIndex(await connect_qdrant())
    await index.ensure_collection(len(vectors[0]))
    await index.upsert_chunks(
        [
            models.PointStruct(id=point_id(chunk.chunk_id), vector=vector, payload=build_chunk_payload(chunk, status=status))
            for chunk, vector in zip(chunks, vectors, strict=True)
        ]
    )
    return len(chunks)
