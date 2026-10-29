"""Which NCERT content is searchable.

A document is searchable only when its ingestion completed, the document is active, and its book is active
and the current version. Both stores carry the result: MongoDB chunk ``status`` (lexical search, context)
and the Qdrant payload ``status`` (vector search). Neither is changed without the other.
"""

from app.core.qdrant import connect_qdrant
from app.models.ncert import IngestionStatus, NCERTBook, NCERTChunk, NCERTContentStatus, NCERTDocument
from app.rag.qdrant_index import QdrantIndex


def is_searchable(book: NCERTBook, document: NCERTDocument) -> bool:
    return (
        book.status == NCERTContentStatus.ACTIVE
        and book.is_current_version
        and document.status == NCERTContentStatus.ACTIVE
    )


async def set_documents_visibility(document_ids: list, visible: bool, index: QdrantIndex | None = None) -> None:
    if not document_ids:
        return
    status = NCERTContentStatus.ACTIVE if visible else NCERTContentStatus.INACTIVE
    # Qdrant first: if it fails, MongoDB still reflects the old state and the operation can be retried.
    index = index or QdrantIndex(await connect_qdrant())
    await index.set_status(status.value, document_ids=[str(item) for item in document_ids])
    await NCERTChunk.find({"document_id": {"$in": list(document_ids)}}).update_many({"$set": {"status": status.value}})


async def apply_book_visibility(book: NCERTBook, index: QdrantIndex | None = None) -> None:
    """Propagate a change to a book's status or current-version flag to every completed document."""
    documents = await NCERTDocument.find(
        NCERTDocument.book_id == book.id, NCERTDocument.ingestion_status == IngestionStatus.COMPLETED
    ).to_list()
    visible = [doc.id for doc in documents if is_searchable(book, doc)]
    hidden = [doc.id for doc in documents if not is_searchable(book, doc)]
    await set_documents_visibility(visible, True, index)
    await set_documents_visibility(hidden, False, index)
