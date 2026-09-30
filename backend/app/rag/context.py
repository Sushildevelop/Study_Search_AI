from app.rag.schemas import RetrievalCitation, RetrievalContext


def build_context(query: str, points) -> RetrievalContext:
    citations: list[RetrievalCitation] = []
    seen: set[str] = set()

    for point in getattr(points, "points", points or []):
        payload = point.payload or {}
        chunk_id = str(payload.get("chunk_id", point.id))
        if chunk_id in seen:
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
                content=str(payload.get("content", "")),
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
