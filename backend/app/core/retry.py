"""Retry policy for calls to external AI providers."""

import asyncio
import logging
import random
from collections.abc import Awaitable, Callable
from typing import TypeVar

import openai

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Transient failures worth retrying. Bad requests, auth errors and content rejections fail immediately.
RETRYABLE_ERRORS = (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError)


async def with_retries(call: Callable[[], Awaitable[T]], *, attempts: int = 3, base_delay: float = 1.0, what: str = "request") -> T:
    """Run ``call`` with exponential backoff and full jitter on transient provider errors."""
    for attempt in range(1, attempts + 1):
        try:
            return await call()
        except RETRYABLE_ERRORS as exc:
            if attempt == attempts:
                raise
            delay = random.uniform(0, base_delay * 2 ** (attempt - 1))
            logger.warning("%s failed (%s), retrying in %.1fs (attempt %d/%d)", what, type(exc).__name__, delay, attempt, attempts)
            await asyncio.sleep(delay)
    raise AssertionError("unreachable")
