import asyncio
from datetime import datetime, timezone
import json
import logging
import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse

from app.api.dependencies import current_user
from app.core.clock import as_utc
from app.core.exceptions import AppError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.models.auth import User
from app.models.chat import ChatMessage, ChatSession, MessageExplainer, MessageFeedback
from app.core.language import DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, SupportedLanguage
from app.schemas.chat import (
    ChatHistoryResponse, ChatMessageRequest, ChatMessageResponse, ChatSessionCreate,
    ChatSessionResponse, ChatSessionUpdate, CitationResponse, ExplainerResponse, FeedbackRequest, SupportedLanguagesResponse,
)
from app.services.chat import ChatService
from app.services.explainers import ExplainerService, ready_message_ids

router = APIRouter(prefix="/chat", tags=["chat"])
logger = logging.getLogger(__name__)


def session_response(item: ChatSession) -> ChatSessionResponse:
    return ChatSessionResponse(
        id=str(item.id), title=item.title, language=item.language,
        class_level=item.class_level, subject=item.subject, status=item.status,
        last_message_at=item.last_message_at, created_at=item.created_at, updated_at=item.updated_at,
    )


def message_response(item: ChatMessage, *, has_explainer: bool = False, feedback=None) -> ChatMessageResponse:
    return ChatMessageResponse(
        id=str(item.id), role=item.role.value, content=item.content,
        status=item.status.value, sequence=item.sequence, grounded=item.grounded, language=item.language,
        citations=[CitationResponse.from_stored(c) for c in item.citations], has_explainer=has_explainer,
        feedback=feedback, created_at=item.created_at,
    )


def explainer_response(explainer: MessageExplainer, *, quota=None) -> ExplainerResponse:
    return ExplainerResponse(
        message_id=str(explainer.message_id), language=explainer.language, storyboard=explainer.storyboard,
        created_at=as_utc(explainer.updated_at), charged=quota is not None, quota=quota,
    )


@router.get("/languages", response_model=SupportedLanguagesResponse)
async def supported_languages():
    return SupportedLanguagesResponse(languages=list(SUPPORTED_LANGUAGES), default=DEFAULT_LANGUAGE)


def sse(event: str, data: dict) -> str:
    # One Server-Sent Event: "event:" and "data:" lines terminated by a blank line.
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/sessions", response_model=ChatSessionResponse)
async def create_session(data: ChatSessionCreate, current_user: User = Depends(current_user)):
    return session_response(await ChatService().create_session(str(current_user.id), data))


@router.get("/sessions", response_model=list[ChatSessionResponse])
async def list_sessions(current_user: User = Depends(current_user), page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    items = await ChatSession.find(ChatSession.user_id == str(current_user.id)).sort(-ChatSession.updated_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return [session_response(x) for x in items]


@router.patch("/sessions/{session_id}", response_model=ChatSessionResponse)
async def update_session(session_id: str, data: ChatSessionUpdate, current_user: User = Depends(current_user)):
    service = ChatService()
    session = await service.get_session(str(current_user.id), session_id)
    if not session:
        raise HTTPException(404, "Chat session not found")
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(session, key, value)
    session.updated_at = datetime.now(timezone.utc)
    await session.save()
    return session_response(session)


@router.get("/sessions/{session_id}/messages", response_model=ChatHistoryResponse)
async def history(session_id: str, current_user: User = Depends(current_user), page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=100)):
    service = ChatService()
    session = await service.get_session(str(current_user.id), session_id)
    if not session:
        raise HTTPException(404, "Chat session not found")
    query = ChatMessage.find(ChatMessage.session_id == session.id)
    total = await query.count()
    items = await query.sort(+ChatMessage.sequence).skip((page - 1) * page_size).limit(page_size).to_list()
    answer_ids = [item.id for item in items if item.role.value == "assistant"]
    explained = await ready_message_ids(answer_ids)
    ratings = {
        str(rating.message_id): rating.value
        for rating in await MessageFeedback.find(
            {"message_id": {"$in": answer_ids}, "user_id": str(current_user.id)}
        ).to_list()
    } if answer_ids else {}
    return ChatHistoryResponse(
        items=[message_response(x, has_explainer=str(x.id) in explained, feedback=ratings.get(str(x.id))) for x in items],
        page=page, page_size=page_size, total=total,
    )


@router.post("/sessions/{session_id}/messages", response_model=dict)
async def send_message(session_id: str, data: ChatMessageRequest, current_user: User = Depends(current_user)):
    service = ChatService()
    session = await service.get_session(str(current_user.id), session_id)
    if not session:
        raise HTTPException(404, "Chat session not found")
    if session.status.value != "active":
        raise HTTPException(409, "Chat session is archived")
    user_message, assistant, quota = await service.send_message(current_user, session, data.content, data.language)
    return {"success": True, "user_message": message_response(user_message), "assistant_message": message_response(assistant), "quota": quota.model_dump(mode="json")}


@router.post("/sessions/{session_id}/messages/stream")
async def stream_message(session_id: str, data: ChatMessageRequest, current_user: User = Depends(current_user)):
    """Answer a question as Server-Sent Events.

    ``start``; ``stage`` ({stage: understanding|searching|checking|writing}) as each real step begins; ``token``
    ({text}) while the answer is written; then ``done`` ({user_message, assistant_message, quota}) carrying the
    validated final answer, or ``error`` ({status_code, detail, code?}). Closing the connection cancels the
    answer and refunds the question.
    """
    service = ChatService()
    session = await service.get_session(str(current_user.id), session_id)
    if not session:
        raise HTTPException(404, "Chat session not found")
    if session.status.value != "active":
        raise HTTPException(409, "Chat session is archived")

    async def event_generator():
        started = time.perf_counter()
        queue: asyncio.Queue[tuple[str, object]] = asyncio.Queue()

        async def on_event(event: str, payload: dict) -> None:
            await queue.put((event, payload))

        async def run() -> None:
            try:
                result = await service.send_message(current_user, session, data.content, data.language, on_event=on_event)
                await queue.put(("result", result))
            except HTTPException as exc:
                await queue.put(("error", {"status_code": exc.status_code, "detail": exc.detail}))
            except AppError as exc:
                await queue.put(("error", {"status_code": exc.status_code, "detail": exc.detail, "code": exc.code}))
            except Exception:
                logger.exception("Streaming answer failed")
                await queue.put(("error", {"status_code": 500, "detail": "Unable to process chat request."}))

        task = asyncio.create_task(run())
        try:
            yield sse("start", {"session_id": session_id})
            while True:
                event, payload = await queue.get()
                if event == "result":
                    user_message, assistant, quota = payload
                    yield sse("done", {
                        "user_message": message_response(user_message).model_dump(mode="json"),
                        "assistant_message": message_response(assistant).model_dump(mode="json"),
                        "quota": quota.model_dump(mode="json"),
                        "latency_ms": int((time.perf_counter() - started) * 1000),
                    })
                    break
                yield sse(event, payload)
                if event == "error":
                    break
        finally:
            # The client went away (Stop button, closed tab): stop generating; the service refunds the question.
            if not task.done():
                task.cancel()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.post("/messages/{message_id}/feedback", response_model=dict)
async def feedback(message_id: str, data: FeedbackRequest, current_user: User = Depends(current_user)):
    result = await ChatService().feedback(str(current_user.id), message_id, data)
    if not result:
        raise HTTPException(404, "Assistant message not found")
    return {"success": True, "feedback": result.model_dump(mode="json")}


@router.get("/messages/{message_id}/explainer", response_model=ExplainerResponse)
async def get_explainer(message_id: str, current_user: User = Depends(current_user)) -> ExplainerResponse:
    """The saved animated explainer for an answer; free to replay."""
    explainer = await ExplainerService().get(current_user, message_id)
    if explainer is None:
        raise NotFoundError("No animation has been made for this answer yet.", code="explainer_not_found")
    return explainer_response(explainer)


@router.post("/messages/{message_id}/explainer", response_model=ExplainerResponse)
async def create_explainer(message_id: str, request: Request, current_user: User = Depends(current_user)) -> ExplainerResponse:
    """Builds an animated explainer from a grounded answer (one AI question), or returns the saved one."""
    await enforce_rate_limit(request, bucket="chat-explainer", limit=10, identifier=str(current_user.id))
    explainer, quota = await ExplainerService().create(current_user, message_id)
    return explainer_response(explainer, quota=quota)
