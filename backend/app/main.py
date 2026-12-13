from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.admin import router as admin_router
from app.api.routes.chat import router as chat_router
from app.api.routes.auth import router as auth_router
from app.api.routes.billing import WEBHOOK_PATH, admin_router as billing_admin_router, router as billing_router
from app.api.routes.health import router as health_router
from app.api.routes.me import router as me_router
from app.api.routes.ncert import router as ncert_router
from app.api.routes.ncert_ingestion import router as ncert_ingestion_router
from app.api.routes.staff import router as staff_router
from app.api.routes.usage import router as usage_router
from app.api.routes.youtube import router as youtube_router
from app.api.routes.animation import router as animation_router
from app.api.routes.mistakes import router as mistakes_router
from app.core.config import settings
from app.core.exceptions import AppError, app_error_handler
from app.core.logging import configure_logging
from app.core.rate_limit import enforce_rate_limit
from app.core.database import close_mongodb, connect_mongodb
from app.core.qdrant import close_qdrant
from app.core.openai import close_openai_client
from app.core.redis import close_redis
from app.services.billing.razorpay import close_razorpay_client
from app.services.email import flush_emails


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging()
    await connect_mongodb()
    yield
    await flush_emails()
    await close_qdrant()
    await close_openai_client()
    await close_razorpay_client()
    await close_redis()
    await close_mongodb()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
    )
    app.add_exception_handler(AppError, app_error_handler)

    @app.middleware("http")
    async def security_middleware(request: Request, call_next):
        # Razorpay delivers webhooks in bursts from a few IPs; they are authenticated by signature instead.
        if request.method != "OPTIONS" and request.url.path != WEBHOOK_PATH:
            try:
                await enforce_rate_limit(request, bucket="api")
            except AppError as exc:
                # Middleware runs outside the exception handlers; reuse the handler so the body keeps its
                # ``code`` and a 429 keeps its Retry-After header.
                return await app_error_handler(request, exc)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept", "Origin", "X-Requested-With"],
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
    app.include_router(mistakes_router, prefix="/api/v1")
    app.include_router(billing_router, prefix="/api/v1")
    app.include_router(billing_admin_router, prefix="/api/v1")
    return app


app = create_app()
