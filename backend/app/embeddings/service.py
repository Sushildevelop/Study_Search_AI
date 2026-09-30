from app.embeddings.base import EmbeddingProvider
from app.embeddings.openai_provider import OpenAIEmbeddingProvider

class EmbeddingService:
    def __init__(self, provider: EmbeddingProvider | None = None):
        self.provider=provider or OpenAIEmbeddingProvider()
    async def embed(self,texts:list[str])->list[list[float]]:
        return await self.provider.embed_documents(texts)
