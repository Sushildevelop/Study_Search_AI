import logging
import sys

from app.core.config import settings


def configure_logging() -> None:
    """Root logging for the API and the workers; the level comes from ``LOG_LEVEL``."""
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        stream=sys.stdout,
    )
