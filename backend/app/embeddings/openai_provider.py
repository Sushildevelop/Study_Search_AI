import asyncio

from openai import AsyncOpenAI

from app.core.config import settings
from app.core.openai import get_openai_client
from app.core.retry import with_retries
from app.embeddings.base import EmbeddingProvider

BATCH_SIZE = 64
# Concurrent batch requests per call: fast ingestion without tripping provider rate limits.
MAX_CONCURRENT_BATCHES = 4
# OpenAI embedding models accept 8,191 tokens; characters are a safe, tokenizer-free upper bound
# (Devanagari runs about 1 token per 2-3 characters, English about 4).
MAX_INPUT_CHARS = 16_000


class OpenAIEmbeddingProvider(EmbeddingProvider):
    def __init__(self, client: AsyncOpenAI | None = None, model: str | None = None) -> None:
        self.client = client or get_openai_client()
        self.model = model or settings.openai_embedding_model
        self.tokens_used = 0

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        semaphore = asyncio.Semaphore(MAX_CONCURRENT_BATCHES)
        batches = [texts[start:start + BATCH_SIZE] for start in range(0, len(texts), BATCH_SIZE)]

        async def run(batch: list[str]) -> list[list[float]]:
            async with semaphore:
                return await self._embed_batch([text[:MAX_INPUT_CHARS] for text in batch])

        results = await asyncio.gather(*(run(batch) for batch in batches))
        return [vector for batch in results for vector in batch]

    async def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        response = await with_retries(
            lambda: self.client.embeddings.create(model=self.model, input=texts), what="Embedding request"
        )
        if response.usage:
            self.tokens_used += response.usage.total_tokens
        vectors = [item.embedding for item in sorted(response.data, key=lambda item: item.index)]
        if len(vectors) != len(texts):
            raise RuntimeError(f"Embedding provider returned {len(vectors)} vectors for {len(texts)} inputs")
        return vectors
