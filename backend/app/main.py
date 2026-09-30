from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.admin import router as admin_router
from app.api.routes.chat import router as chat_router
from app.api.routes.auth import router as auth_router
from app.api.routes.health import router as health_router
from app.api.routes.me import router as me_router
from app.api.routes.ncert import router as ncert_router
from app.api.routes.ncert_ingestion import router as ncert_ingestion_router
from app.api.routes.staff import router as staff_router
from app.api.routes.usage import router as usage_router
from app.api.routes.youtube import router as youtube_router
from app.api.routes.animation import router as animation_router
from app.core.config import settings
from app.core.database import close_mongodb
from app.core.qdrant import close_qdrant
from app.core.redis import close_redis


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_qdrant()
    await close_redis()
    await close_mongodb()


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name, version=settings.app_version, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[x.strip() for x in settings.cors_origins.split(",") if x.strip()],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )
    app.include_router(health_router, prefix="/api/v1")
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(me_router, prefix="/api/v1")
    app.include_router(admin_router, prefix="/api/v1")
    app.include_router(ncert_router, prefix="/api/v1")
    app.include_router(ncert_ingestion_router, prefix="/api/v1")
    app.include_router(staff_router, prefix="/api/v1")
    app.include_router(chat_router, prefix="/api/v1")
    app.include_router(usage_router, prefix="/api/v1")
    app.include_router(youtube_router, prefix="/api/v1")
    app.include_router(animation_router, prefix="/api/v1")
    return app


app = create_app()
