from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import OperationFailure

from app.core.config import settings
from app.models.auth import AuditLog, OneTimeCode, PasswordResetToken, RefreshToken, User, UserSession
from app.models.ncert import IngestionJob, NCERTBook, NCERTChapter, NCERTChunk, NCERTDocument, NCERTSection
from app.models.chat import ChatMessage, ChatSession, MessageExplainer, MessageFeedback
from app.models.usage import AIUsage, DailyUserUsage
from app.models.billing import BillingAccount, Payment, Subscription, WebhookEvent
from app.models.mistakes import MistakeCheck

DOCUMENT_MODELS = [
    User, UserSession, RefreshToken, OneTimeCode, PasswordResetToken, AuditLog,
    NCERTBook, NCERTChapter, NCERTSection, NCERTDocument, NCERTChunk, IngestionJob,
    ChatSession, ChatMessage, MessageFeedback, MessageExplainer, AIUsage, DailyUserUsage,
    BillingAccount, Subscription, Payment, WebhookEvent, MistakeCheck,
]

# MongoDB refuses to replace an index whose options changed (e.g. it became unique) in place.
_INDEX_CONFLICT_CODES = {85, 86}  # IndexOptionsConflict, IndexKeySpecsConflict

_client: AsyncIOMotorClient | None = None
_initialized = False


def _get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=5000,
            minPoolSize=settings.mongodb_min_pool_size,
            maxPoolSize=settings.mongodb_max_pool_size,
            waitQueueTimeoutMS=settings.mongodb_wait_queue_timeout_ms,
            retryWrites=True,
            retryReads=True,
        )
    return _client


async def connect_mongodb() -> AsyncIOMotorClient:
    """Connect once and initialise Beanie; later calls only verify the connection is alive."""
    global _initialized
    client = _get_client()
    await client.admin.command("ping")
    if not _initialized:
        try:
            await init_beanie(database=client[settings.mongodb_database], document_models=DOCUMENT_MODELS)
        except OperationFailure as exc:
            if exc.code in _INDEX_CONFLICT_CODES:
                raise RuntimeError(
                    "MongoDB indexes no longer match the models (an index changed, for example it became unique). "
                    "Run `python -m app.cli sync-indexes` once, then start the app again."
                ) from exc
            raise
        _initialized = True
    return client


async def sync_indexes() -> None:
    """Make every collection's indexes match the models: drop changed or removed indexes, create the new ones.

    Startup never drops indexes, because several processes start at once. Run this from one process after an
    upgrade that changes index definitions. A unique index fails to build while duplicate rows exist.
    """
    global _initialized
    client = _get_client()
    await client.admin.command("ping")
    await init_beanie(
        database=client[settings.mongodb_database], document_models=DOCUMENT_MODELS, allow_index_dropping=True
    )
    _initialized = True


async def close_mongodb() -> None:
    global _client, _initialized
    if _client is not None:
        _client.close()
        _client = None
        _initialized = False
