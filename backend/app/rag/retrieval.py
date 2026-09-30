from qdrant_client import models

from app.core.qdrant import connect_qdrant
from app.core.config import settings


async def search_ncert(
    vector: list[float],
    *,
    class_level: int | None = None,
    subject: str | None = None,
    language: str | None = None,
    book_id: str | None = None,
    chapter_id: str | None = None,
    limit: int = 8,
    score_threshold: float = 0.35,
    diversify: bool = True,
):
    must = [models.FieldCondition(key="status", match=models.MatchValue(value="active"))]
    for key, value in (
        ("class_level", class_level),
        ("subject", subject),
        ("language", language),
        ("book_id", book_id),
        ("chapter_id", chapter_id),
    ):
        if value is not None:
            must.append(models.FieldCondition(key=key, match=models.MatchValue(value=value)))

    client = await connect_qdrant()
    result = await client.query_points(
        collection_name=settings.qdrant_collection,
        query=vector,
        query_filter=models.Filter(must=must),
        limit=min(max(limit, 1), 50),
        score_threshold=score_threshold,
        with_payload=True,
    )
    if not diversify:
        return result
    seen_documents=set()
    selected=[]
    for point in result.points:
        payload=point.payload or {}
        key=(payload.get("document_id"), payload.get("parent_chunk_id") or payload.get("chunk_id"))
        if key in seen_documents:
            continue
        seen_documents.add(key)
        selected.append(point)
    result.points=selected[:limit]
    return result
