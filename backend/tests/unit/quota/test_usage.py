import pytest
from types import SimpleNamespace
from fastapi import HTTPException
from app.models.auth import RoleName
from app.services.usage import UsageService

class FakeRedis:
    def __init__(self, result): self.result = result
    async def eval(self, *args): return self.result

@pytest.mark.asyncio
async def test_staff_has_no_customer_quota():
    user = SimpleNamespace(id="staff-1", role_name=RoleName.STAFF)
    usage_id, status = await UsageService().reserve(user)
    assert usage_id and status.limit == 0 and status.remaining == 0

@pytest.mark.asyncio
async def test_customer_quota_rejects_when_limit_reached(monkeypatch):
    user = SimpleNamespace(id="customer-1", role_name=RoleName.CUSTOMER)
    monkeypatch.setattr("app.services.usage.connect_redis", lambda: _redis(FakeRedis([-1, 50])))
    monkeypatch.setattr("app.services.usage.get_daily_ai_question_limit", lambda _user: _redis(50))
    with pytest.raises(HTTPException) as exc:
        await UsageService().reserve(user)
    assert exc.value.status_code == 429
    assert exc.value.detail["code"] == "DAILY_AI_QUOTA_EXCEEDED"

async def _redis(value): return value

@pytest.mark.asyncio
async def test_customer_quota_uses_plan_limit(monkeypatch):
    user = SimpleNamespace(id="customer-2", role_name=RoleName.CUSTOMER)
    redis = FakeRedis([-1, 500])
    async def capture_eval(script, keys, key, limit, reset_at):
        redis.limit = limit
        return redis.result
    redis.eval = capture_eval
    monkeypatch.setattr("app.services.usage.connect_redis", lambda: _redis(redis))
    monkeypatch.setattr("app.services.usage.get_daily_ai_question_limit", lambda _user: _redis(500))
    with pytest.raises(HTTPException) as exc:
        await UsageService().reserve(user)
    assert redis.limit == 500
    assert exc.value.detail["limit"] == 500
