from datetime import date, datetime, time, timedelta, timezone
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.redis import connect_redis
from app.models.auth import RoleName, User
from app.models.usage import AIUsage, AIUsageStatus, DailyUserUsage
from app.schemas.usage import UsageStatusResponse


class UsageService:
    _reserve_script = """
    local current = redis.call('GET', KEYS[1])
    current = tonumber(current or '0')
    local limit = tonumber(ARGV[1])
    if current >= limit then
        return {-1, current}
    end
    local next = redis.call('INCR', KEYS[1])
    redis.call('EXPIREAT', KEYS[1], ARGV[2])
    return {next, next}
    """

    @staticmethod
    def _today() -> date:
        return datetime.now(timezone.utc).date()

    @staticmethod
    def _reset_at(day: date | None = None) -> datetime:
        target = (day or UsageService._today()) + timedelta(days=1)
        return datetime.combine(target, time.min, tzinfo=timezone.utc)

    @staticmethod
    def _key(user_id: str, day: date | None = None) -> str:
        return f"studysearch:quota:{user_id}:{(day or UsageService._today()).isoformat()}"

    @staticmethod
    async def _mongo_sync(user_id: str, day: date, used: int) -> None:
        now = datetime.now(timezone.utc)
        record = await DailyUserUsage.find_one(
            DailyUserUsage.user_id == user_id,
            DailyUserUsage.usage_date == day,
        )
        if record:
            record.ai_questions_used = used
            record.ai_question_limit = settings.daily_ai_question_limit
            record.last_request_at = now
            record.updated_at = now
            await record.save()
        else:
            await DailyUserUsage(
                user_id=user_id,
                usage_date=day,
                ai_questions_used=used,
                ai_question_limit=settings.daily_ai_question_limit,
                first_request_at=now,
                last_request_at=now,
            ).insert()

    async def status(self, user: User) -> UsageStatusResponse:
        day = self._today()
        if user.role_name != RoleName.CUSTOMER:
            return UsageStatusResponse(used=0, limit=0, remaining=0, reset_at=self._reset_at(day))
        redis = await connect_redis()
        raw = await redis.get(self._key(str(user.id), day))
        used = int(raw or 0)
        return UsageStatusResponse(
            used=used,
            limit=settings.daily_ai_question_limit,
            remaining=max(settings.daily_ai_question_limit - used, 0),
            reset_at=self._reset_at(day),
        )

    async def reserve(self, user: User, *, session_id: str | None = None) -> tuple[str, UsageStatusResponse]:
        if user.role_name != RoleName.CUSTOMER:
            return uuid4().hex, UsageStatusResponse(used=0, limit=0, remaining=0, reset_at=self._reset_at())
        day = self._today()
        redis = await connect_redis()
        key = self._key(str(user.id), day)
        result = await redis.eval(self._reserve_script, 1, key, settings.daily_ai_question_limit, int(self._reset_at(day).timestamp()))
        used = int(result[0] if result[0] != -1 else result[1])
        if result[0] == -1:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "DAILY_AI_QUOTA_EXCEEDED",
                    "message": "Daily AI question limit reached.",
                    "used": used,
                    "limit": settings.daily_ai_question_limit,
                    "remaining": 0,
                    "reset_at": self._reset_at(day).isoformat(),
                },
            )
        await self._mongo_sync(str(user.id), day, used)
        usage_id = uuid4().hex
        await AIUsage(
            user_id=str(user.id),
            usage_date=day,
            request_id=usage_id,
            session_id=session_id,
            status=AIUsageStatus.RESERVED,
        ).insert()
        return usage_id, UsageStatusResponse(
            used=used,
            limit=settings.daily_ai_question_limit,
            remaining=max(settings.daily_ai_question_limit - used, 0),
            reset_at=self._reset_at(day),
        )

    async def complete(self, request_id: str, *, model_name: str | None, latency_ms: int | None, message_id: str | None = None) -> None:
        usage = await AIUsage.find_one(AIUsage.request_id == request_id)
        if usage:
            usage.status = AIUsageStatus.COMPLETED
            usage.model_name = model_name
            usage.latency_ms = latency_ms
            usage.message_id = message_id
            usage.completed_at = datetime.now(timezone.utc)
            await usage.save()

    async def fail(self, request_id: str, *, latency_ms: int | None = None) -> None:
        usage = await AIUsage.find_one(AIUsage.request_id == request_id)
        if usage:
            usage.status = AIUsageStatus.FAILED
            usage.latency_ms = latency_ms
            usage.completed_at = datetime.now(timezone.utc)
            await usage.save()
