import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch):
    # The global limiter needs Redis; these tests cover health reporting only.
    async def allow(*args, **kwargs):
        return None

    monkeypatch.setattr("app.main.enforce_rate_limit", allow)


def test_health() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "status": "ok",
        "service": "studysearch-api",
    }


def test_readiness_reports_dependencies(monkeypatch) -> None:
    async def healthy():
        return object()

    monkeypatch.setattr("app.api.routes.health.connect_mongodb", healthy)
    monkeypatch.setattr("app.api.routes.health.ping_redis", healthy)
    monkeypatch.setattr("app.api.routes.health.ping_qdrant", healthy)

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "status": "ready",
        "checks": {
            "mongodb": "ok",
            "redis": "ok",
            "qdrant": "ok",
        },
    }


def test_readiness_reports_dependency_failure(monkeypatch) -> None:
    async def healthy():
        return object()

    async def failing():
        raise RuntimeError("dependency unavailable")

    monkeypatch.setattr("app.api.routes.health.connect_mongodb", healthy)
    monkeypatch.setattr("app.api.routes.health.ping_redis", failing)
    monkeypatch.setattr("app.api.routes.health.ping_qdrant", healthy)

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "success": False,
        "status": "not_ready",
        "checks": {
            "mongodb": "ok",
            "redis": "error",
            "qdrant": "ok",
        },
    }
