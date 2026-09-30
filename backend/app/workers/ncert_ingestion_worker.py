import asyncio

from app.core.redis import connect_redis
from app.ingestion.processor import process_ingestion_job
from app.ingestion.queue import QUEUE_NAME


async def run_worker() -> None:
    redis = await connect_redis()
    while True:
        item = await redis.blpop(QUEUE_NAME, timeout=5)
        if not item:
            continue
        _, job_id = item
        try:
            await process_ingestion_job(job_id)
        except Exception:
            continue


if __name__ == "__main__":
    asyncio.run(run_worker())
