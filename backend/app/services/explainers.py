"""Animated explanations for chat answers: generated once per answer, then replayed from MongoDB.

* Only grounded answers (with cited NCERT passages) get an explainer, so every scene is backed by evidence.
* The unique ``message_id`` index is the lock: one request generates, concurrent ones get
  ``explainer_in_progress``. A generation that died (worker restart) is taken over after ``STALE_AFTER``.
* Generating costs one AI question from the daily quota and is refunded if it fails or is cancelled.
"""

import asyncio
from datetime import timedelta

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.animation.explainer import ExplainerGenerationError, ExplainerGenerator, Passage
from app.core.clock import as_utc, utc_now
from app.core.exceptions import ConflictError, NotFoundError, ServiceUnavailableError
from app.models.auth import User
from app.models.chat import ChatMessage, ChatMessageRole, ExplainerStatus, MessageExplainer, MessageStatus
from app.schemas.usage import UsageStatusResponse
from app.services.usage import UsageService

STALE_AFTER = timedelta(minutes=3)


def _object_id(value: str) -> PydanticObjectId:
    if not PydanticObjectId.is_valid(value):
        raise NotFoundError("Answer not found.", code="message_not_found")
    return PydanticObjectId(value)


async def ready_message_ids(message_ids: list[PydanticObjectId]) -> set[str]:
    """Which of these answers already have an explainer (for the "Replay" label in chat history)."""
    if not message_ids:
        return set()
    rows = await MessageExplainer.get_motor_collection().find(
        {"message_id": {"$in": message_ids}, "status": ExplainerStatus.READY.value}, {"message_id": 1}
    ).to_list(None)
    return {str(row["message_id"]) for row in rows}


class ExplainerService:
    def __init__(self, generator: ExplainerGenerator | None = None, usage: UsageService | None = None) -> None:
        self._generator = generator
        self.usage = usage or UsageService()

    @property
    def generator(self) -> ExplainerGenerator:
        # Built lazily: reading a cached explainer never needs an AI client.
        if self._generator is None:
            self._generator = ExplainerGenerator()
        return self._generator

    async def _answer(self, user: User, message_id: str) -> ChatMessage:
        message = await ChatMessage.find_one(
            ChatMessage.id == _object_id(message_id),
            ChatMessage.user_id == str(user.id),
            ChatMessage.role == ChatMessageRole.ASSISTANT,
        )
        if message is None:
            raise NotFoundError("Answer not found.", code="message_not_found")
        return message

    async def get(self, user: User, message_id: str) -> MessageExplainer | None:
        message = await self._answer(user, message_id)
        return await MessageExplainer.find_one(
            MessageExplainer.message_id == message.id, MessageExplainer.status == ExplainerStatus.READY
        )

    async def _claim(self, message: ChatMessage) -> MessageExplainer:
        """Takes the generation slot for this answer, or explains why it cannot."""
        now = utc_now()
        try:
            return await MessageExplainer(
                message_id=message.id, session_id=message.session_id, user_id=message.user_id,
                language=message.language, started_at=now,
            ).insert()
        except DuplicateKeyError:
            pass
        # A previous attempt failed or was abandoned: take it over atomically.
        claimed = await MessageExplainer.get_motor_collection().find_one_and_update(
            {
                "message_id": message.id,
                "$or": [
                    {"status": ExplainerStatus.FAILED.value},
                    {"status": ExplainerStatus.GENERATING.value, "started_at": {"$lt": (now - STALE_AFTER).replace(tzinfo=None)}},
                ],
            },
            {"$set": {"status": ExplainerStatus.GENERATING.value, "started_at": now, "updated_at": now, "error": None}},
        )
        if claimed is None:
            raise ConflictError("This animation is already being prepared.", code="explainer_in_progress")
        return await MessageExplainer.get(claimed["_id"])

    async def _question_for(self, message: ChatMessage) -> str:
        question = await ChatMessage.find(
            ChatMessage.session_id == message.session_id,
            ChatMessage.role == ChatMessageRole.USER,
            ChatMessage.sequence < message.sequence,
        ).sort(-ChatMessage.sequence).limit(1).to_list()
        return question[0].content if question else ""

    async def create(self, user: User, message_id: str) -> tuple[MessageExplainer, UsageStatusResponse | None]:
        """Returns the explainer for an answer, generating it on first request. Quota is returned when charged."""
        message = await self._answer(user, message_id)
        existing = await MessageExplainer.find_one(MessageExplainer.message_id == message.id)
        if existing and existing.status == ExplainerStatus.READY:
            return existing, None
        if message.status != MessageStatus.COMPLETED or not message.citations:
            raise ConflictError(
                "Animated explanations are available for answers backed by NCERT sources.", code="explainer_unavailable"
            )
        if existing and existing.status == ExplainerStatus.GENERATING and utc_now() - as_utc(existing.started_at) < STALE_AFTER:
            raise ConflictError("This animation is already being prepared.", code="explainer_in_progress")

        explainer = await self._claim(message)
        try:
            usage_id, quota = await self.usage.reserve(user, session_id=str(message.session_id))
        except BaseException:
            # Out of questions (or Redis down): release the slot so a later attempt can run.
            await self._finish(explainer, ExplainerStatus.FAILED, error="quota")
            raise

        passages = [
            Passage(
                index=citation.get("index") or position,
                book_name=citation.get("book_name", "NCERT"),
                chapter_name=citation.get("chapter_name"),
                page_number=citation.get("page_number"),
                content=citation.get("content") or "",
            )
            for position, citation in enumerate(message.citations, start=1)
        ]
        try:
            result = await self.generator.generate(
                question=await self._question_for(message),
                answer=message.content,
                passages=passages,
                language=message.language.value if message.language.value != "auto" else "en",
            )
        except (ExplainerGenerationError, asyncio.CancelledError) as exc:
            await self.usage.fail(usage_id)
            await self._finish(explainer, ExplainerStatus.FAILED, error=type(exc).__name__)
            if isinstance(exc, asyncio.CancelledError):
                raise
            raise ServiceUnavailableError(
                "We couldn't build the animation right now. Your question was not counted; please try again.",
                code="explainer_failed",
            ) from exc

        await self.usage.complete(usage_id, model_name=result.model_name, latency_ms=result.latency_ms, message_id=str(message.id))
        explainer.storyboard = result.storyboard.model_dump(mode="json")
        explainer.model_name = result.model_name
        explainer.latency_ms = result.latency_ms
        await self._finish(explainer, ExplainerStatus.READY)
        return explainer, quota

    @staticmethod
    async def _finish(explainer: MessageExplainer, status: ExplainerStatus, *, error: str | None = None) -> None:
        explainer.status = status
        explainer.error = error
        explainer.updated_at = utc_now()
        await explainer.save()
