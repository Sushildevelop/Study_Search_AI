import pytest
from fastapi import HTTPException
from types import SimpleNamespace

from app.core import rate_limit


class FakeRedis:
    def __init__(self):
        self.count = 0
        self.expired = None

    async def incr(self, key):
        self.count += 1
        return self.count

    async def expire(self, key, seconds):
        self.expired = seconds


@pytest.mark.asyncio
async def test_rate_limit_rejects_after_limit(monkeypatch):
    redis = FakeRedis()
    monkeypatch.setattr(rate_limit, "connect_redis", lambda: _resolved(redis))
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="127.0.0.1"))

    await rate_limit.enforce_rate_limit(request, bucket="test", limit=2, window_seconds=60)
    await rate_limit.enforce_rate_limit(request, bucket="test", limit=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc:
        await rate_limit.enforce_rate_limit(request, bucket="test", limit=2, window_seconds=60)
    assert exc.value.status_code == 429
    assert redis.expired == 60


async def _resolved(value):
    return value
