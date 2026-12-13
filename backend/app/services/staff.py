"""Staff workspace: tutor quality analytics, the review queue for answers learners marked unhelpful, and
learner visibility for support.

Staff see the question and answer behind a negative rating, because judging the answer is the job; they never
see payment details or other conversations.
"""

import asyncio
from datetime import datetime, timedelta
import re
from typing import Any, Literal

from beanie import PydanticObjectId

from app.core.clock import as_utc, utc_now
from app.core.exceptions import NotFoundError
from app.models.auth import RoleName, User
from app.models.billing import Subscription
from app.models.chat import ChatMessage, ChatMessageRole, MessageFeedback, MessageFeedbackValue, ReviewResolution
from app.models.ncert import IngestionJob, IngestionStatus, NCERTBook
from app.models.usage import AIUsage, DailyUserUsage
from app.schemas.staff import (
    FailedJob,
    IngestionSummary,
    LearnerListResponse,
    LearnerRow,
    QualityDay,
    RateComparison,
    ReviewItem,
    ReviewListResponse,
    ReviewSource,
    StaffOverviewResponse,
    StaffRange,
)
from app.services.analytics import COUNTED_USAGE, Window, aggregate, count, day_of, period, ratio, split
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.learning_insights import language_counts, topic_counts
from app.services.users import users_by_id

RANGE_DAYS = {"7d": 7, "30d": 30}
ANSWER_PREVIEW_CHARS = 2000
REVIEW_PREVIEW = 4
TOP_TOPICS = 8
FAILED_JOBS = 5

ReviewFilter = Literal["open", "resolved", "dismissed", "all"]

_NEGATIVE = MessageFeedbackValue.NEGATIVE.value


def _review_query(status: ReviewFilter) -> dict[str, Any]:
    query: dict[str, Any] = {"value": _NEGATIVE}
    if status == "open":
        query["resolution"] = None
    elif status != "all":
        query["resolution"] = status
    return query


# --- Overview ----------------------------------------------------------------------------------------


async def _answer_quality(window: Window) -> tuple[RateComparison, int | None, dict[str, dict[str, int]]]:
    totals, daily = await asyncio.gather(
        aggregate(ChatMessage, [
            {"$match": {"role": ChatMessageRole.ASSISTANT.value, "created_at": window.both()}},
            {"$group": {
                "_id": period("created_at", window),
                "n": {"$sum": 1},
                "grounded": {"$sum": {"$cond": ["$grounded", 1, 0]}},
                "latency": {"$avg": "$latency_ms"},
            }},
        ]),
        aggregate(ChatMessage, [
            {"$match": {"role": ChatMessageRole.ASSISTANT.value, "created_at": window.current()}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": 1}, "grounded": {"$sum": {"$cond": ["$grounded", 1, 0]}}}},
        ]),
    )
    by_period = {row["_id"]: row for row in totals}
    current, previous = by_period.get("current", {}), by_period.get("previous", {})
    rates = RateComparison(
        current=ratio(int(current.get("grounded") or 0), int(current.get("n") or 0)),
        previous=ratio(int(previous.get("grounded") or 0), int(previous.get("n") or 0)),
    )
    latency = current.get("latency")
    return rates, (round(latency) if latency is not None else None), {row["_id"]: row for row in daily}


async def _ingestion() -> IngestionSummary:
    statuses, failures = await asyncio.gather(
        aggregate(IngestionJob, [{"$group": {"_id": "$status", "n": {"$sum": 1}}}]),
        IngestionJob.find(IngestionJob.status == IngestionStatus.FAILED).sort(-IngestionJob.updated_at).limit(FAILED_JOBS).to_list(),
    )
    books = {
        str(book.id): book.name
        for book in await NCERTBook.find({"_id": {"$in": list({job.book_id for job in failures})}}).to_list()
    } if failures else {}
    return IngestionSummary(
        jobs={status: next((row["n"] for row in statuses if row["_id"] == status.value), 0) for status in IngestionStatus},
        recent_failures=[
            FailedJob(id=str(job.id), book_name=books.get(str(job.book_id)), error=job.error_message,
                      attempts=job.attempts, updated_at=as_utc(job.updated_at))
            for job in failures
        ],
    )


async def build_overview(range_key: StaffRange, *, now: datetime | None = None) -> StaffOverviewResponse:
    window = Window(RANGE_DAYS[range_key], now or utc_now())
    usage_match = {"created_at": window.both(), "status": {"$in": COUNTED_USAGE}}
    today = datetime.combine(window.now.date(), datetime.min.time())

    usage, usage_daily, quality, feedback_daily, open_reviews, resolved, at_limit, topics, languages, preview, ingestion = await asyncio.gather(
        aggregate(AIUsage, [
            {"$match": usage_match},
            {"$group": {"_id": period("created_at", window), "value": {"$sum": "$question_count"}, "users": {"$addToSet": "$user_id"}}},
            {"$project": {"value": 1, "learners": {"$size": "$users"}}},
        ]),
        aggregate(AIUsage, [
            {"$match": {"created_at": window.current(), "status": {"$in": COUNTED_USAGE}}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": "$question_count"}}},
        ]),
        _answer_quality(window),
        aggregate(MessageFeedback, [
            {"$match": {"value": _NEGATIVE, "created_at": window.current()}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": 1}}},
        ]),
        count(MessageFeedback, _review_query("open")),
        count(MessageFeedback, {"value": _NEGATIVE, "reviewed_at": window.current()}),
        count(DailyUserUsage, {"usage_date": today, "$expr": {"$gte": ["$ai_questions_used", "$ai_question_limit"]}, "ai_question_limit": {"$gt": 0}}),
        topic_counts({"created_at": window.current()}, TOP_TOPICS),
        language_counts({"created_at": window.current()}),
        list_reviews("open", page=1, page_size=REVIEW_PREVIEW),
        _ingestion(),
    )
    grounded_rate, latency, answers_by_day = quality
    questions_by_day = {row["_id"]: row["n"] for row in usage_daily}
    negative_by_day = {row["_id"]: row["n"] for row in feedback_daily}
    return StaffOverviewResponse(
        generated_at=window.now,
        range=range_key,
        range_start=window.start_day,
        questions=split(usage),
        learners=split(usage, "learners"),
        grounded_rate=grounded_rate,
        avg_latency_ms=latency,
        open_reviews=open_reviews,
        resolved_reviews=resolved,
        learners_at_limit_today=at_limit,
        series=[
            QualityDay(
                date=day,
                questions=int(questions_by_day.get(day) or 0),
                answers=int(answers_by_day.get(day, {}).get("n") or 0),
                grounded=int(answers_by_day.get(day, {}).get("grounded") or 0),
                negative_feedback=int(negative_by_day.get(day) or 0),
            )
            for day in window.days_list()
        ],
        topics=topics,
        languages=languages,
        review_preview=preview.items,
        ingestion=ingestion,
    )


# --- Review queue ------------------------------------------------------------------------------------


async def _review_items(feedback: list[MessageFeedback]) -> list[ReviewItem]:
    if not feedback:
        return []
    messages = {str(item.id): item for item in await ChatMessage.find({"_id": {"$in": [f.message_id for f in feedback]}}).to_list()}
    # The question is the user message right before each answer in its session (one indexed lookup per item,
    # bounded by the page size and run concurrently).
    async def question_for(message: ChatMessage) -> tuple[str, str]:
        previous = await ChatMessage.find(
            ChatMessage.session_id == message.session_id,
            ChatMessage.role == ChatMessageRole.USER,
            ChatMessage.sequence < message.sequence,
        ).sort(-ChatMessage.sequence).limit(1).to_list()
        return str(message.id), previous[0].content if previous else ""

    questions = dict(await asyncio.gather(*(question_for(message) for message in messages.values())))
    users = await users_by_id({f.user_id for f in feedback} | {f.reviewed_by for f in feedback if f.reviewed_by})

    items = []
    for entry in feedback:
        message = messages.get(str(entry.message_id))
        learner = users.get(entry.user_id)
        reviewer = users.get(entry.reviewed_by or "")
        items.append(ReviewItem(
            id=str(entry.id),
            value=entry.value,
            reason=entry.reason,
            comment=entry.comment,
            created_at=as_utc(entry.created_at),
            learner_id=entry.user_id,
            learner_name=learner.full_name if learner else None,
            learner_email=learner.email if learner else None,
            message_id=str(entry.message_id),
            question=questions.get(str(entry.message_id), ""),
            answer=(message.content[:ANSWER_PREVIEW_CHARS] if message else "This answer was deleted."),
            grounded=bool(message and message.grounded),
            language=message.language if message else "en",
            sources=[
                ReviewSource(index=c.get("index") or position, book_name=c.get("book_name") or "NCERT",
                             chapter_name=c.get("chapter_name"), page_number=c.get("page_number"))
                for position, c in enumerate(message.citations if message else [], start=1)
            ],
            resolution=entry.resolution,
            review_note=entry.review_note,
            reviewed_by_name=reviewer.full_name if reviewer else None,
            reviewed_at=as_utc(entry.reviewed_at) if entry.reviewed_at else None,
        ))
    return items


async def list_reviews(status: ReviewFilter, *, page: int, page_size: int) -> ReviewListResponse:
    query = MessageFeedback.find(_review_query(status))
    total, open_total = await asyncio.gather(query.count(), count(MessageFeedback, _review_query("open")))
    feedback = await query.sort(-MessageFeedback.created_at, -MessageFeedback.id).skip((page - 1) * page_size).limit(page_size).to_list()
    return ReviewListResponse(items=await _review_items(feedback), page=page, page_size=page_size, total=total, open_total=open_total)


async def resolve_review(feedback_id: str, resolution: ReviewResolution, note: str | None, staff: User, client: ClientInfo) -> ReviewItem:
    entry = await MessageFeedback.get(PydanticObjectId(feedback_id)) if PydanticObjectId.is_valid(feedback_id) else None
    if entry is None or entry.value != MessageFeedbackValue.NEGATIVE:
        raise NotFoundError("Review item not found.", code="review_not_found")
    entry.resolution, entry.review_note = resolution, note or None
    entry.reviewed_by, entry.reviewed_at = str(staff.id), utc_now()
    await entry.save()
    await record_audit(f"staff.review_{resolution.value}", actor_user_id=str(staff.id), target_type="message_feedback",
                       target_id=feedback_id, ip_address=client.ip_address)
    return (await _review_items([entry]))[0]


# --- Learners ----------------------------------------------------------------------------------------


def _search(q: str | None) -> dict[str, Any]:
    query: dict[str, Any] = {"role_name": RoleName.CUSTOMER.value}
    if q and q.strip():
        pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"email": pattern}, {"full_name": pattern}]
    return query


async def list_learners(*, q: str | None, sort: Literal["recent", "active"], page: int, page_size: int, now: datetime | None = None) -> LearnerListResponse:
    now = now or utc_now()
    naive_now = now.replace(tzinfo=None)
    month_ago = naive_now - timedelta(days=30)
    week_ago = naive_now - timedelta(days=7)
    search = _search(q)

    if sort == "active":
        # Rank by questions in the last 30 days; learners with none are not listed in this view.
        match: dict[str, Any] = {"created_at": {"$gte": month_ago}, "status": {"$in": COUNTED_USAGE}}
        if q and q.strip():
            match["user_id"] = {"$in": [str(user.id) for user in await User.find(search).limit(500).to_list()]}
        ranked = await aggregate(AIUsage, [
            {"$match": match},
            {"$group": {"_id": "$user_id", "n": {"$sum": "$question_count"}}},
            {"$sort": {"n": -1, "_id": 1}},
        ])
        total = len(ranked)
        ids = [row["_id"] for row in ranked[(page - 1) * page_size: page * page_size]]
        found = await users_by_id(set(ids))
        users = [found[user_id] for user_id in ids if user_id in found]
    else:
        finder = User.find(search)
        total = await finder.count()
        users = await finder.sort(-User.created_at).skip((page - 1) * page_size).limit(page_size).to_list()

    ids = [str(user.id) for user in users]
    stats, pro = await asyncio.gather(
        aggregate(AIUsage, [
            {"$match": {"user_id": {"$in": ids}, "created_at": {"$gte": month_ago}, "status": {"$in": COUNTED_USAGE}}},
            {"$group": {
                "_id": "$user_id",
                "month": {"$sum": "$question_count"},
                "week": {"$sum": {"$cond": [{"$gte": ["$created_at", week_ago]}, "$question_count", 0]}},
                "last": {"$max": "$created_at"},
            }},
        ]),
        Subscription.find({"user_id": {"$in": ids}, "access_until": {"$gt": naive_now}}).to_list(),
    )
    by_user = {row["_id"]: row for row in stats}
    pro_users = {item.user_id for item in pro}
    return LearnerListResponse(
        items=[
            LearnerRow(
                user_id=str(user.id),
                name=user.full_name,
                email=user.email,
                status=user.status,
                plan="pro" if str(user.id) in pro_users else "free",
                joined_at=as_utc(user.created_at),
                questions_7d=int(by_user.get(str(user.id), {}).get("week") or 0),
                questions_30d=int(by_user.get(str(user.id), {}).get("month") or 0),
                last_active_at=as_utc(by_user[str(user.id)]["last"]) if str(user.id) in by_user else None,
            )
            for user in users
        ],
        page=page,
        page_size=page_size,
        total=total,
    )
