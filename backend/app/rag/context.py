from beanie import PydanticObjectId

from app.models.ncert import NCERTChunk
from app.rag.schemas import RetrievalCitation, RetrievalContext


async def build_context(query: str, points, *, expand_parents: bool = True) -> RetrievalContext:
    citations: list[RetrievalCitation] = []
    seen: set[str] = set()

    raw = getattr(points, "points", points or [])
    parent_ids = {
        str((point.payload or {}).get("parent_chunk_id"))
        for point in raw
        if (point.payload or {}).get("parent_chunk_id")
    }
    parents = {}
    if expand_parents and parent_ids:
        valid_ids = [PydanticObjectId(value) for value in parent_ids if PydanticObjectId.is_valid(value)]
        parent_docs = await NCERTChunk.find(
            {"_id": {"$in": valid_ids}}
        ).to_list()
        parents = {str(doc.id): doc for doc in parent_docs}

    for point in raw:
        payload = point.payload or {}
        chunk_id = str(payload.get("chunk_id", point.id))
        parent_id = payload.get("parent_chunk_id")
        if parent_id and str(parent_id) in parents:
            parent = parents[str(parent_id)]
            content = parent.content
        else:
            content = str(payload.get("content", ""))
        if chunk_id in seen or not content:
            continue
        seen.add(chunk_id)
        citations.append(
            RetrievalCitation(
                chunk_id=chunk_id,
                document_id=str(payload.get("document_id", "")),
                book_id=str(payload.get("book_id", "")),
                book_name=str(payload.get("book_name", "")),
                chapter_name=payload.get("chapter_name"),
                section_name=payload.get("section_name"),
                page_number=payload.get("page_number"),
                score=float(point.score),
                content=content,
            )
        )

    citations.sort(key=lambda item: item.score, reverse=True)
    context_text = "\n\n".join(
        f"[{index}] {citation.content}\nSource: {citation.book_name}"
        f"{f', Chapter {citation.chapter_name}' if citation.chapter_name else ''}"
        f"{f', Page {citation.page_number}' if citation.page_number else ''}"
        for index, citation in enumerate(citations, start=1)
    )
    return RetrievalContext(
        query=query,
        evidence_found=bool(citations),
        citations=citations,
        context_text=context_text,
    )
