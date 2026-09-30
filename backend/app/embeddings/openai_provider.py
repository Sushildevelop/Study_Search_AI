import asyncio
from openai import AsyncOpenAI
from app.core.openai import get_openai_client
from app.core.config import settings
from app.embeddings.base import EmbeddingProvider

class OpenAIEmbeddingProvider(EmbeddingProvider):
    def __init__(self, client: AsyncOpenAI | None = None) -> None:
        self.client = client or get_openai_client()

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts: return []
        results=[]
        for start in range(0,len(texts),64):
            results.extend(await self._embed_batch_with_retry(texts[start:start+64]))
        return results

    async def _embed_batch_with_retry(self,texts:list[str])->list[list[float]]:
        last_error=None
        for attempt in range(3):
            try:
                response=await self.client.embeddings.create(model=settings.openai_embedding_model,input=texts)
                return [x.embedding for x in sorted(response.data,key=lambda x:x.index)]
            except Exception as exc:
                last_error=exc
                if attempt<2: await asyncio.sleep(2**attempt)
        raise RuntimeError("OpenAI embedding request failed after retries") from last_error
