import time
from datetime import datetime, timezone

from beanie import PydanticObjectId

from app.agents.orchestrator import AgenticRAGOrchestrator
from app.core.config import settings
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, MessageFeedback, MessageFeedbackValue, MessageStatus


class ChatService:
    def __init__(self, orchestrator: AgenticRAGOrchestrator | None = None):
        self.orchestrator = orchestrator or AgenticRAGOrchestrator()

    async def create_session(self, user_id: str, data):
        session = ChatSession(
            user_id=user_id,
            title=(data.title or "New chat").strip() or "New chat",
            language=data.language,
            class_level=data.class_level,
            subject=data.subject,
            book_id=PydanticObjectId(data.book_id) if data.book_id else None,
            chapter_id=PydanticObjectId(data.chapter_id) if data.chapter_id else None,
        )
        await session.insert()
        return session

    async def get_session(self, user_id: str, session_id: str):
        return await ChatSession.find_one(
            ChatSession.id == PydanticObjectId(session_id),
            ChatSession.user_id == user_id,
        )

    async def send_message(self, user_id: str, session: ChatSession, content: str, language: str | None = None):
        count = await ChatMessage.find(ChatMessage.session_id == session.id).count()
        user_message = ChatMessage(
            session_id=session.id,
            user_id=user_id,
            role=ChatMessageRole.USER,
            content=content,
            sequence=count,
        )
        await user_message.insert()

        started = time.perf_counter()
        try:
            result = await self.orchestrator.run(
                content,
                class_level=session.class_level,
                subject=session.subject,
                language=language or session.language,
                book_id=str(session.book_id) if session.book_id else None,
                chapter_id=str(session.chapter_id) if session.chapter_id else None,
            )
            assistant = ChatMessage(
                session_id=session.id,
                user_id=user_id,
                role=ChatMessageRole.ASSISTANT,
                content=result.answer,
                status=MessageStatus.COMPLETED,
                sequence=count + 1,
                citations=[c.model_dump() for c in result.citations],
                grounded=result.evidence_found and result.stop_reason == "grounding_verified",
                model_name=settings.openai_chat_model,
                retrieval_count=len(result.citations),
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
            await assistant.insert()
            session.last_message_at = datetime.now(timezone.utc)
            session.updated_at = session.last_message_at
            await session.save()
            return user_message, assistant
        except Exception:
            assistant = ChatMessage(
                session_id=session.id,
                user_id=user_id,
                role=ChatMessageRole.ASSISTANT,
                content="I couldn't process this question right now. Please try again.",
                status=MessageStatus.FAILED,
                sequence=count + 1,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
            await assistant.insert()
            raise

    async def feedback(self, user_id: str, message_id: str, data):
        message = await ChatMessage.find_one(
            ChatMessage.id == PydanticObjectId(message_id),
            ChatMessage.user_id == user_id,
            ChatMessage.role == ChatMessageRole.ASSISTANT,
        )
        if not message:
            return None
        existing = await MessageFeedback.find_one(
            MessageFeedback.message_id == message.id,
            MessageFeedback.user_id == user_id,
        )
        if existing:
            existing.value = data.value
            existing.reason = data.reason
            existing.comment = data.comment
            await existing.save()
            return existing
        feedback = MessageFeedback(
            message_id=message.id,
            session_id=message.session_id,
            user_id=user_id,
            value=data.value,
            reason=data.reason,
            comment=data.comment,
        )
        await feedback.insert()
        return feedback
