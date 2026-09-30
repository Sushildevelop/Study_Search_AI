from qdrant_client import AsyncQdrantClient, models
from app.core.config import settings

class QdrantIndex:
    def __init__(self,client:AsyncQdrantClient): self.client=client

    async def ensure_collection(self,vector_size:int)->None:
        if not await self.client.collection_exists(settings.qdrant_collection):
            await self.client.create_collection(
                collection_name=settings.qdrant_collection,
                vectors_config=models.VectorParams(size=vector_size,distance=models.Distance.COSINE),
            )

    async def upsert_chunks(self,points:list[models.PointStruct])->None:
        if points:
            await self.client.upsert(collection_name=settings.qdrant_collection,points=points,wait=True)

    async def delete_document_chunks(self,document_id:str)->None:
        await self.client.delete(
            collection_name=settings.qdrant_collection,
            points_selector=models.FilterSelector(filter=models.Filter(must=[
                models.FieldCondition(key="document_id",match=models.MatchValue(value=document_id))
            ])),wait=True,
        )
