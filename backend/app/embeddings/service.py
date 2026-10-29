from app.embeddings.base import EmbeddingProvider
from app.embeddings.openai_provider import OpenAIEmbeddingProvider


class EmbeddingService:
    def __init__(self, provider: EmbeddingProvider | None = None):
        self.provider = provider or OpenAIEmbeddingProvider()

    async def embed(self, texts: list[str]) -> list[list[float]]:
        return await self.provider.embed_documents(texts)

    async def embed_query(self, text: str) -> list[float]:
        vectors = await self.provider.embed_documents([text])
        if not vectors:
            raise RuntimeError("Embedding provider returned no vector for the query")
        return vectors[0]


def chunk_embedding_text(*, book_name: str, heading_path: list[str], content: str) -> str:
    """Text embedded for a chunk: the content prefixed with where it sits in the book.

    A child chunk such as "It is formed when..." is ambiguous on its own; the book and heading path give the
    embedding its topic ("contextual chunk headers"). Confirm the effect on your corpus with ``rag-eval``.
    """
    location = " > ".join([book_name, *heading_path]) if book_name else " > ".join(heading_path)
    return f"{location}\n{content}" if location else content
