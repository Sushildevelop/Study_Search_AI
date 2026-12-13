import asyncio
import time
from datetime import datetime, timezone

from beanie import PydanticObjectId
from pymongo.errors import DuplicateKeyError

from app.agents.orchestrator import AgenticRAGOrchestrator
from app.core.config import settings
from app.core.language import normalize_language
from app.models.auth import User
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, MessageFeedback, MessageStatus
from app.services.usage import UsageService


class ChatService:
    def __init__(self, orchestrator: AgenticRAGOrchestrator | None = None, usage_service: UsageService | None = None):
        self.orchestrator = orchestrator or AgenticRAGOrchestrator()
        self.usage_service = usage_service or UsageService()

    async def create_session(self, user_id: str, data):
        session = ChatSession(
            user_id=user_id, title=(data.title or "New chat").strip() or "New chat",
            language=normalize_language(data.language).value, class_level=data.class_level, subject=data.subject,
            book_id=PydanticObjectId(data.book_id) if data.book_id else None,
            chapter_id=PydanticObjectId(data.chapter_id) if data.chapter_id else None,
        )
        await session.insert()
        return session

    async def get_session(self, user_id: str, session_id: str):
        # A malformed id is simply "not found", never a server error.
        if not PydanticObjectId.is_valid(session_id):
            return None
        return await ChatSession.find_one(ChatSession.id == PydanticObjectId(session_id), ChatSession.user_id == user_id)

    async def _history(self, session: ChatSession) -> list[dict[str, str]]:
        """The last few completed turns, oldest first, for resolving follow-up questions."""
        if settings.rag_history_turns <= 0:
            return []
        recent = await ChatMessage.find(
            ChatMessage.session_id == session.id, ChatMessage.status == MessageStatus.COMPLETED
        ).sort(-ChatMessage.sequence).limit(settings.rag_history_turns * 2).to_list()
        return [{"role": message.role.value, "content": message.content} for message in reversed(recent)]

    async def send_message(self, user: User, session: ChatSession, content: str, language: str | None = None, *, on_event=None):
        usage_id, quota = await self.usage_service.reserve(user, session_id=str(session.id))
        history = await self._history(session)
        count = await ChatMessage.find(ChatMessage.session_id == session.id).count()
        user_message = ChatMessage(session_id=session.id, user_id=str(user.id), role=ChatMessageRole.USER, content=content, language=normalize_language(language or session.language), sequence=count)
        await user_message.insert()
        started = time.perf_counter()
        try:
            result = await self.orchestrator.run(
                content, history=history, class_level=session.class_level, subject=session.subject,
                language=language or session.language,
                book_id=str(session.book_id) if session.book_id else None,
                chapter_id=str(session.chapter_id) if session.chapter_id else None,
                on_event=on_event,
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            assistant = ChatMessage(
                session_id=session.id, user_id=str(user.id), role=ChatMessageRole.ASSISTANT,
                content=result.answer, language=normalize_language(result.language), status=MessageStatus.COMPLETED, sequence=count + 1,
                citations=[c.model_dump() for c in result.citations],
                grounded=result.grounded,
                model_name=settings.openai_chat_model, retrieval_count=len(result.citations), latency_ms=latency_ms,
                diagnostics=result.diagnostics,
            )
            await assistant.insert()
            session.last_message_at = datetime.now(timezone.utc)
            session.updated_at = session.last_message_at
            await session.save()
            await self.usage_service.complete(usage_id, model_name=settings.openai_chat_model, latency_ms=latency_ms, message_id=str(assistant.id))
            return user_message, assistant, quota
        except asyncio.CancelledError:
            # The student stopped the answer (closed the stream): give the question back, store no answer.
            await self.usage_service.fail(usage_id, latency_ms=int((time.perf_counter() - started) * 1000))
            raise
        except Exception:
            latency_ms = int((time.perf_counter() - started) * 1000)
            await self.usage_service.fail(usage_id, latency_ms=latency_ms)
            assistant = ChatMessage(
                session_id=session.id, user_id=str(user.id), role=ChatMessageRole.ASSISTANT,
                content="I couldn't process this question right now. Please try again.", status=MessageStatus.FAILED,
                sequence=count + 1, latency_ms=latency_ms,
            )
            await assistant.insert()
            raise

    async def feedback(self, user_id: str, message_id: str, data):
        # A malformed id is simply "not found", never a server error.
        if not PydanticObjectId.is_valid(message_id):
            return None
        message = await ChatMessage.find_one(ChatMessage.id == PydanticObjectId(message_id), ChatMessage.user_id == user_id, ChatMessage.role == ChatMessageRole.ASSISTANT)
        if not message:
            return None
        existing = await MessageFeedback.find_one(MessageFeedback.message_id == message.id, MessageFeedback.user_id == user_id)
        if not existing:
            feedback = MessageFeedback(message_id=message.id, session_id=message.session_id, user_id=user_id, value=data.value, reason=data.reason, comment=data.comment)
            try:
                await feedback.insert()
                return feedback
            except DuplicateKeyError:
                # A parallel request rated the message first; update that rating instead.
                existing = await MessageFeedback.find_one(MessageFeedback.message_id == message.id, MessageFeedback.user_id == user_id)
                if existing is None:
                    raise
        existing.value, existing.reason, existing.comment = data.value, data.reason, data.comment
        # A new rating is new information: it goes back into the staff review queue.
        existing.resolution = existing.review_note = existing.reviewed_by = existing.reviewed_at = None
        await existing.save()
        return existing
