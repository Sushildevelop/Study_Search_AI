"""Processes queued NCERT documents: parse, chunk, store and index them.

    python -m app.workers.ncert_ingestion_worker
"""

import asyncio
import logging

from app.core.database import connect_mongodb
from app.core.logging import configure_logging
from app.core.redis import connect_redis
from app.ingestion.processor import process_ingestion_job
from app.ingestion.queue import QUEUE_NAME

logger = logging.getLogger(__name__)


async def run_worker() -> None:
    configure_logging()
    # The processor reads and writes Beanie documents, which only work after Beanie is initialised.
    await connect_mongodb()
    redis = await connect_redis()
    logger.info("NCERT ingestion worker started")
    while True:
        item = await redis.blpop(QUEUE_NAME, timeout=5)
        if not item:
            continue
        _, job_id = item
        try:
            await process_ingestion_job(job_id)
            logger.info("Ingestion job %s completed", job_id)
        except Exception:
            # The processor has already marked the job and document as failed; keep serving the queue.
            logger.exception("Ingestion job %s failed", job_id)


if __name__ == "__main__":
    asyncio.run(run_worker())
