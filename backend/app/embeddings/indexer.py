from hashlib import sha256
from uuid import UUID
from qdrant_client import models

from app.core.qdrant import connect_qdrant
from app.embeddings.service import EmbeddingService
from app.models.ncert import NCERTChunk
from app.core.config import settings


async def index_document_chunks(document_id: str) -> int:
    chunks = await NCERTChunk.find(NCERTChunk.document_id == document_id, NCERTChunk.status == "active").sort(+NCERTChunk.sequence).to_list()
    if not chunks:
        return 0

    embeddings = await EmbeddingService().embed([chunk.content for chunk in chunks])
    if not embeddings:
        return 0

    qdrant = await connect_qdrant()
    from app.rag.qdrant_index import QdrantIndex
    index = QdrantIndex(qdrant)
    await index.ensure_collection(len(embeddings[0]))

    points = []
    for chunk, vector in zip(chunks, embeddings):
        point_id = str(UUID(hex=sha256(chunk.chunk_id.encode()).hexdigest()[:32]))
        points.append(
            models.PointStruct(
                id=point_id,
                vector=vector,
                payload={
                    "chunk_id": chunk.chunk_id,
                    "document_id": str(chunk.document_id),
                    "book_id": str(chunk.book_id),
                    "chapter_id": str(chunk.chapter_id) if chunk.chapter_id else None,
                    "section_id": str(chunk.section_id) if chunk.section_id else None,
                    "parent_chunk_id": str(chunk.parent_chunk_id) if chunk.parent_chunk_id else None,
                    "content": chunk.content,
                    "page_number": chunk.page_number,
                    "heading_path": chunk.heading_path,
                    "class_level": chunk.class_level,
                    "subject": chunk.subject,
                    "language": chunk.language,
                    "book_name": chunk.book_name,
                    "chapter_name": chunk.chapter_name,
                    "section_name": chunk.section_name,
                    "document_version": chunk.document_version,
                    "status": chunk.status.value,
                    "chunk_type": chunk.chunk_type.value,
                    "sequence": chunk.sequence,
                },
            )
        )
    # Drop the document's previous vectors first, so re-indexing never leaves stale or orphaned points.
    await index.delete_document_chunks(document_id)
    await index.upsert_chunks(points)
    await NCERTChunk.find(NCERTChunk.document_id == document_id).update_many({"$set": {"embedding_model": settings.openai_embedding_model}})
    return len(points)
