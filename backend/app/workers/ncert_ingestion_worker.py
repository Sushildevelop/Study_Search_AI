"""Processes queued NCERT documents: parse, chunk, store and index them.

    python -m app.workers.ncert_ingestion_worker
"""

import asyncio
import logging
import time

from app.core.database import connect_mongodb
from app.core.logging import configure_logging
from app.core.redis import connect_redis
from app.ingestion.processor import process_ingestion_job, recover_stalled_jobs
from app.ingestion.queue import QUEUE_NAME

logger = logging.getLogger(__name__)

RECOVERY_INTERVAL_SECONDS = 600
# Must stay below the Redis client's 5-second socket timeout: a blocking pop that waits as long as the socket
# allows makes the client give up first and raise, which used to crash an idle worker.
QUEUE_POLL_SECONDS = 2
QUEUE_ERROR_BACKOFF_SECONDS = 5


async def _recover() -> None:
    try:
        await recover_stalled_jobs()
    except Exception:
        logger.exception("Stalled-job recovery failed")


async def run_worker() -> None:
    configure_logging()
    # The processor reads and writes Beanie documents, which only work after Beanie is initialised.
    await connect_mongodb()
    redis = await connect_redis()
    logger.info("NCERT ingestion worker started")
    await _recover()
    last_recovery = time.monotonic()
    while True:
        if time.monotonic() - last_recovery >= RECOVERY_INTERVAL_SECONDS:
            await _recover()
            last_recovery = time.monotonic()
        try:
            item = await redis.blpop(QUEUE_NAME, timeout=QUEUE_POLL_SECONDS)
        except Exception:
            # Redis restarting or briefly unreachable must not take the worker down; the pool reconnects.
            logger.exception("Could not read the ingestion queue; retrying in %ds", QUEUE_ERROR_BACKOFF_SECONDS)
            await asyncio.sleep(QUEUE_ERROR_BACKOFF_SECONDS)
            continue
        if not item:
            continue
        _, job_id = item
        try:
            await process_ingestion_job(job_id)
        except Exception:
            # The processor has already marked the job and document as failed; keep serving the queue.
            logger.exception("Ingestion job %s failed", job_id)


if __name__ == "__main__":
    asyncio.run(run_worker())
