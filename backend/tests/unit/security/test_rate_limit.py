from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core import rate_limit
from app.core.exceptions import ServiceUnavailableError, TooManyRequestsError


class FakePipeline:
    def __init__(self, redis):
        self.redis = redis
        self.ops = []

    def incr(self, key):
        self.ops.append(("incr", key))
        return self

    def expire(self, key, seconds, nx=False):
        self.ops.append(("expire", key, seconds, nx))
        return self

    async def execute(self):
        self.redis.transactions.append(self.ops)
        self.redis.count += 1
        return [self.redis.count, True]

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class FakeRedis:
    def __init__(self):
        self.count = 0
        self.transactions = []

    def pipeline(self, transaction=True):
        assert transaction, "INCR and EXPIRE must run in one transaction"
        return FakePipeline(self)


def _request(headers=None):
    return SimpleNamespace(headers=headers or {}, client=SimpleNamespace(host="10.0.0.9"))


@pytest.fixture
def redis(monkeypatch):
    fake = FakeRedis()

    async def connect():
        return fake

    monkeypatch.setattr(rate_limit, "connect_redis", connect)
    return fake


async def test_rate_limit_rejects_after_limit_with_retry_after(redis):
    for _ in range(2):
        await rate_limit.enforce_rate_limit(_request(), bucket="test", limit=2, window_seconds=60)
    with pytest.raises(TooManyRequestsError) as exc:
        await rate_limit.enforce_rate_limit(_request(), bucket="test", limit=2, window_seconds=60)
    assert exc.value.status_code == 429
    assert exc.value.code == "rate_limited"
    assert exc.value.headers == {"Retry-After": "60"}
    # The window is set atomically with the increment and never extended (NX).
    assert redis.transactions[0][1] == ("expire", "studysearch:ratelimit:test:10.0.0.9", 60, True)


async def test_redis_failure_is_503_unless_fail_open(monkeypatch):
    async def broken():
        raise ConnectionError("redis down")

    monkeypatch.setattr(rate_limit, "connect_redis", broken)
    with pytest.raises(ServiceUnavailableError):
        await rate_limit.enforce_rate_limit(_request(), bucket="test")
    monkeypatch.setattr(rate_limit.settings, "rate_limit_fail_open", True)
    await rate_limit.enforce_rate_limit(_request(), bucket="test")


def test_client_ip_ignores_spoofable_forwarded_entries(monkeypatch):
    monkeypatch.setattr(rate_limit.settings, "trust_proxy_headers", True)
    assert rate_limit.get_client_ip(_request({"x-forwarded-for": "1.1.1.1, 203.0.113.7"})) == "203.0.113.7"
    assert rate_limit.get_client_ip(_request({"x-real-ip": "198.51.100.2"})) == "198.51.100.2"
    monkeypatch.setattr(rate_limit.settings, "trust_proxy_headers", False)
    assert rate_limit.get_client_ip(_request({"x-real-ip": "198.51.100.2"})) == "10.0.0.9"


def test_middleware_429_keeps_code_and_retry_after(monkeypatch):
    import app.main as main

    async def limited(*args, **kwargs):
        raise TooManyRequestsError("Slow down.", code="rate_limited", headers={"Retry-After": "60"})

    monkeypatch.setattr(main, "enforce_rate_limit", limited)
    response = TestClient(main.app).get("/api/v1/health")
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"
    assert response.json() == {"detail": "Slow down.", "code": "rate_limited"}
