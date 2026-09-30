from app.core.redis import connect_redis

QUEUE_NAME = "studysearch:ncert:ingestion"


async def enqueue_ingestion_job(job_id: str) -> None:
    redis = await connect_redis()
    await redis.rpush(QUEUE_NAME, job_id)
