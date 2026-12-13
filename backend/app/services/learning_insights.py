"""A learner's own dashboard: streak, 12-week activity, the NCERT chapters they explored and their chats.

Everything is scoped to one user and bounded by date, so each query touches at most a year of that
learner's records.
"""

import asyncio
from datetime import date, datetime, timedelta
from typing import Any

from app.core.clock import utc_now
from app.models.auth import User
from app.models.chat import ChatMessage, ChatMessageRole, ChatSession, ChatSessionStatus, ExplainerStatus, MessageExplainer
from app.models.usage import AIUsage
from app.schemas.insights import (
    ActivityDay,
    LanguageCount,
    LearningInsightsResponse,
    RecentSession,
    Streak,
    TopicCount,
)
from app.services.analytics import COUNTED_USAGE, Window, aggregate, count, day_of, period, ratio, split

ACTIVITY_DAYS = 84
STREAK_LOOKBACK_DAYS = 366
TOPIC_LOOKBACK_DAYS = 90
TOP_TOPICS = 6
RECENT_SESSIONS = 5


def compute_streak(active_days: set[date], today: date) -> Streak:
    """Current streak counts back from today, or from yesterday when today has no question yet (the streak is
    still alive until the day ends)."""
    active_today = today in active_days
    cursor = today if active_today else today - timedelta(days=1)
    current = 0
    while cursor in active_days:
        current += 1
        cursor -= timedelta(days=1)

    longest = run = 0
    previous: date | None = None
    for day in sorted(active_days):
        run = run + 1 if previous is not None and day - previous == timedelta(days=1) else 1
        longest = max(longest, run)
        previous = day
    return Streak(current=current, longest=max(longest, current), active_today=active_today)


def _naive(day: date) -> datetime:
    return datetime.combine(day, datetime.min.time())


async def topic_counts(match: dict[str, Any], limit: int) -> list[TopicCount]:
    """The NCERT chapters cited by the assistant answers matched, ranked by how many answers cited them."""
    rows = await aggregate(ChatMessage, [
        {"$match": {**match, "role": ChatMessageRole.ASSISTANT.value}},
        {"$unwind": "$citations"},
        {"$group": {
            "_id": {"book": "$citations.book_name", "chapter": "$citations.chapter_name"},
            "messages": {"$addToSet": "$_id"},
        }},
        {"$project": {"n": {"$size": "$messages"}}},
        {"$sort": {"n": -1}},
        {"$limit": limit},
    ])
    return [
        TopicCount(book=row["_id"].get("book") or "NCERT", chapter=row["_id"].get("chapter"), questions=row["n"])
        for row in rows
    ]


async def language_counts(match: dict[str, Any]) -> list[LanguageCount]:
    rows = await aggregate(ChatMessage, [
        {"$match": {**match, "role": ChatMessageRole.ASSISTANT.value}},
        {"$group": {"_id": "$language", "n": {"$sum": 1}}},
        {"$sort": {"n": -1}},
    ])
    return [LanguageCount(language=row["_id"], answers=row["n"]) for row in rows if row["_id"]]


async def build_insights(user: User, *, now: datetime | None = None) -> LearningInsightsResponse:
    now = now or utc_now()
    today = now.date()
    user_id = str(user.id)
    week = Window(7, now)
    counted = {"user_id": user_id, "status": {"$in": COUNTED_USAGE}}

    days, total, weekly, chats, explainers, answers, topics, languages, sessions = await asyncio.gather(
        aggregate(AIUsage, [
            {"$match": {**counted, "created_at": {"$gte": _naive(today - timedelta(days=STREAK_LOOKBACK_DAYS))}}},
            {"$group": {"_id": day_of("created_at"), "n": {"$sum": "$question_count"}}},
        ]),
        aggregate(AIUsage, [{"$match": counted}, {"$group": {"_id": None, "n": {"$sum": "$question_count"}}}]),
        aggregate(AIUsage, [
            {"$match": {**counted, "created_at": week.both()}},
            {"$group": {"_id": period("created_at", week), "value": {"$sum": "$question_count"}}},
        ]),
        count(ChatSession, {"user_id": user_id}),
        count(MessageExplainer, {"user_id": user_id, "status": ExplainerStatus.READY.value}),
        aggregate(ChatMessage, [
            {"$match": {"user_id": user_id, "role": ChatMessageRole.ASSISTANT.value,
                        "created_at": {"$gte": _naive(today - timedelta(days=29))}}},
            {"$group": {"_id": None, "n": {"$sum": 1}, "grounded": {"$sum": {"$cond": ["$grounded", 1, 0]}}}},
        ]),
        topic_counts({"user_id": user_id, "created_at": {"$gte": _naive(today - timedelta(days=TOPIC_LOOKBACK_DAYS))}}, TOP_TOPICS),
        language_counts({"user_id": user_id, "created_at": {"$gte": _naive(today - timedelta(days=TOPIC_LOOKBACK_DAYS))}}),
        ChatSession.find(ChatSession.user_id == user_id, ChatSession.status == ChatSessionStatus.ACTIVE)
        .sort(-ChatSession.last_message_at, -ChatSession.updated_at).limit(RECENT_SESSIONS).to_list(),
    )

    per_day = {row["_id"]: int(row["n"]) for row in days}
    active_days = {date.fromisoformat(key) for key, value in per_day.items() if value > 0}
    answer_stats = answers[0] if answers else {}
    activity_start = today - timedelta(days=ACTIVITY_DAYS - 1)
    return LearningInsightsResponse(
        generated_at=now,
        streak=compute_streak(active_days, today),
        questions_total=int(total[0]["n"]) if total else 0,
        week=split(weekly),
        chats_total=chats,
        explainers_total=explainers,
        grounded_rate=ratio(int(answer_stats.get("grounded") or 0), int(answer_stats.get("n") or 0)),
        activity=[
            ActivityDay(date=day, questions=per_day.get(day.isoformat(), 0))
            for day in (activity_start + timedelta(days=offset) for offset in range(ACTIVITY_DAYS))
        ],
        topics=topics,
        languages=languages,
        recent_sessions=[
            RecentSession(id=str(item.id), title=item.title, last_message_at=item.last_message_at) for item in sessions
        ],
    )
