from openai import AsyncOpenAI

from app.core.config import settings

_client: AsyncOpenAI | None = None

# Reasoning models (o-series, GPT-5 and GPT-6 families) reject a non-default temperature and count hidden reasoning
# tokens against ``max_completion_tokens``, so they need different request parameters.
_REASONING_MODEL_PREFIXES = ("o1", "o3", "o4", "gpt-5", "gpt-6")
# Extra completion budget for reasoning tokens, so the visible answer is not cut off.
_REASONING_TOKEN_HEADROOM = 2000


def get_openai_client() -> AsyncOpenAI:
    """Shared client. Created even without an API key, because services build it eagerly in their
    constructors; calls then fail with an authentication error only on the paths that use AI."""
    global _client
    if _client is None:
        _client = AsyncOpenAI(api_key=settings.openai_api_key, max_retries=2, timeout=30.0)
    return _client


def is_reasoning_model(model: str) -> bool:
    return model.lower().startswith(_REASONING_MODEL_PREFIXES)


def chat_params(model: str, *, temperature: float, max_tokens: int) -> dict:
    """Request parameters valid for ``model``. ``temperature`` applies only to non-reasoning models."""
    if is_reasoning_model(model):
        return {"model": model, "max_completion_tokens": max_tokens + _REASONING_TOKEN_HEADROOM, "reasoning_effort": "low"}
    return {"model": model, "temperature": temperature, "max_completion_tokens": max_tokens}


async def close_openai_client() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
