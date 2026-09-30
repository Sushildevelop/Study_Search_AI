from fastapi import APIRouter

from app.core.database import connect_mongodb
from app.core.qdrant import connect_qdrant
from app.core.redis import connect_redis

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health() -> dict[str, object]:
    return {"success": True, "status": "ok", "service": "studysearch-api"}


@router.get("/health/ready")
async def readiness() -> dict[str, object]:
    checks: dict[str, str] = {}
    checks["mongodb"] = await _run_check(connect_mongodb)
    checks["redis"] = await _run_check(connect_redis)
    checks["qdrant"] = await _run_check(connect_qdrant)
    ready = all(value == "ok" for value in checks.values())
    return {
        "success": ready,
        "status": "ready" if ready else "not_ready",
        "checks": checks,
    }


async def _run_check(checker) -> str:
    try:
        await checker()
        return "ok"
    except Exception:
        return "error"
