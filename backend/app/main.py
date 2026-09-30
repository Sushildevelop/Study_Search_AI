from fastapi import FastAPI

from app.api.routes.health import router as health_router
from app.core.config import settings


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="StudySearch AI backend API.",
    )
    app.include_router(health_router, prefix="/api/v1")
    return app


app = create_app()
