from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient

from app.core.config import settings
from app.models.auth import EmailVerificationToken, PasswordResetToken, Permission, RefreshTokenSession, Role, User, UserSession, AuditLog
from app.models.ncert import IngestionJob, NCERTBook, NCERTChapter, NCERTChunk, NCERTDocument, NCERTSection
from app.models.chat import ChatMessage, ChatSession, MessageFeedback
from app.models.usage import AIUsage, DailyUserUsage
from app.models.chat import ChatMessage, ChatSession, MessageFeedback
from app.models.usage import AIUsage, DailyUserUsage

_client: AsyncIOMotorClient | None = None


async def connect_mongodb() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(\n            settings.mongodb_uri,\n            serverSelectionTimeoutMS=5000,\n            minPoolSize=settings.mongodb_min_pool_size,\n            maxPoolSize=settings.mongodb_max_pool_size,\n            waitQueueTimeoutMS=settings.mongodb_wait_queue_timeout_ms,\n            retryWrites=True,\n            retryReads=True,\n        )
    await _client.admin.command("ping")
    await init_beanie(
        database=_client[settings.mongodb_database],
        document_models=[
            User, Role, Permission, UserSession, RefreshTokenSession, EmailVerificationToken,
            PasswordResetToken, AuditLog, NCERTBook, NCERTChapter, NCERTSection, NCERTDocument,
            NCERTChunk, IngestionJob, ChatSession, ChatMessage, MessageFeedback, AIUsage, DailyUserUsage,
        ],
    )
    return _client


async def close_mongodb() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None
