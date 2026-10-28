"""Periodically re-syncs subscriptions with Razorpay so a missed webhook never strands a customer.

    python -m app.workers.billing_worker
"""

import asyncio
import logging

from app.core.config import settings
from app.core.database import connect_mongodb
from app.core.logging import configure_logging
from app.services.billing.subscriptions import reconcile_subscriptions

logger = logging.getLogger(__name__)


async def run_worker() -> None:
    configure_logging()
    await connect_mongodb()
    interval = settings.billing_reconcile_interval_minutes * 60
    while True:
        if settings.billing_enabled:
            try:
                report = await reconcile_subscriptions()
                logger.info("Billing reconcile: %s", report)
            except Exception:
                logger.exception("Billing reconcile run failed")
        await asyncio.sleep(interval)


if __name__ == "__main__":
    asyncio.run(run_worker())
