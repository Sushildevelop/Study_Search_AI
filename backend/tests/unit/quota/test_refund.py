from datetime import date, datetime, time

from beanie import init_beanie
from mongomock_motor import AsyncMongoMockClient
import pytest

from app.core.database import DOCUMENT_MODELS
from app.models.usage import AIUsage, AIUsageStatus, DailyUserUsage
from app.services import usage as usage_module
from app.services.usage import UsageService


class FakeRedis:
    def __init__(self, value: int):
        self.value = value

    async def eval(self, script, numkeys, key, *args):
        if "DECR" in script and self.value > 0:
            self.value -= 1
        return self.value


@pytest.fixture
async def redis(monkeypatch):
    client = AsyncMongoMockClient()
    await init_beanie(database=client["quota"], document_models=DOCUMENT_MODELS)
    fake = FakeRedis(3)

    async def connect():
        return fake

    monkeypatch.setattr(usage_module, "connect_redis", connect)
    return fake


async def test_failed_question_is_refunded_exactly_once(redis):
    day = date(2026, 10, 29)
    await DailyUserUsage.get_motor_collection().insert_one(
        {"user_id": "u1", "usage_date": datetime.combine(day, time.min), "ai_questions_used": 3, "ai_question_limit": 50}
    )
    await AIUsage(user_id="u1", usage_date=day, request_id="r1").insert()

    service = UsageService()
    await service.fail("r1", latency_ms=1200)
    await service.fail("r1", latency_ms=1200)  # a duplicate call must not refund again

    assert redis.value == 2
    usage = await AIUsage.find_one(AIUsage.request_id == "r1")
    assert usage.status == AIUsageStatus.FAILED and usage.latency_ms == 1200
    mirror = await DailyUserUsage.find_one(DailyUserUsage.user_id == "u1")
    assert mirror.ai_questions_used == 2


async def test_completed_question_is_not_refunded(redis):
    await AIUsage(user_id="u1", usage_date=date(2026, 10, 29), request_id="r2", status=AIUsageStatus.COMPLETED).insert()
    await UsageService().fail("r2")
    assert redis.value == 3
