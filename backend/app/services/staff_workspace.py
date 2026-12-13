"""An admin's read-only view of staff members: who they are and the review work they have done.

The staff overview page is the same for every staff member (it describes the whole tutor), so a staff member's own
workspace is their review work: the unhelpful ratings they resolved or dismissed, and the actions they took.
"""

import asyncio
import re
from datetime import date, datetime, timedelta
from typing import Any

from beanie import PydanticObjectId

from app.core.clock import as_utc, utc_now
from app.core.exceptions import NotFoundError
from app.models.auth import AuditLog, RoleName, User
from app.models.chat import MessageFeedback, MessageFeedbackValue, ReviewResolution
from app.schemas.staff import (
    StaffMemberListResponse,
    StaffMemberProfile,
    StaffMemberRow,
    StaffWorkspaceResponse,
    StaffWorkStats,
)
from app.schemas.insights import ActivityDay
from app.services.admin_dashboard import audit_entry
from app.services.analytics import Window, aggregate, count, day_of, period, split
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.learning_insights import ACTIVITY_DAYS, STREAK_LOOKBACK_DAYS, compute_streak
from app.services.staff import _review_items
from app.services.users import users_by_id

RECENT_REVIEWS = 5
RECENT_ACTIONS = 8

_NEGATIVE = MessageFeedbackValue.NEGATIVE.value


def _reviewed_by(user_ids: str | dict[str, Any]) -> dict[str, Any]:
    """Unhelpful ratings this staff member (or these members) reviewed."""
    return {"value": _NEGATIVE, "reviewed_by": user_ids, "resolution": {"$ne": None}}


def _naive(day: date) -> datetime:
    return datetime.combine(day, datetime.min.time())


async def list_staff_members(*, q: str | None, page: int, page_size: int, now: datetime | None = None) -> StaffMemberListResponse:
    naive_now = (now or utc_now()).replace(tzinfo=None)
    query: dict[str, Any] = {"role_name": RoleName.STAFF.value}
    if q and q.strip():
        pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"email": pattern}, {"full_name": pattern}]

    finder = User.find(query)
    total = await finder.count()
    members = await finder.sort(-User.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    ids = [str(member.id) for member in members]

    rows = await aggregate(MessageFeedback, [
        {"$match": _reviewed_by({"$in": ids})},
        {"$group": {
            "_id": "$reviewed_by",
            "total": {"$sum": 1},
            "month": {"$sum": {"$cond": [{"$gte": ["$reviewed_at", naive_now - timedelta(days=30)]}, 1, 0]}},
            "week": {"$sum": {"$cond": [{"$gte": ["$reviewed_at", naive_now - timedelta(days=7)]}, 1, 0]}},
            "last": {"$max": "$reviewed_at"},
        }},
    ]) if ids else []
    by_member = {row["_id"]: row for row in rows}

    return StaffMemberListResponse(
        items=[
            StaffMemberRow(
                user_id=str(member.id),
                name=member.full_name,
                email=member.email,
                status=member.status,
                joined_at=as_utc(member.created_at),
                last_login_at=as_utc(member.last_login_at) if member.last_login_at else None,
                reviews_7d=int(by_member.get(str(member.id), {}).get("week") or 0),
                reviews_30d=int(by_member.get(str(member.id), {}).get("month") or 0),
                reviews_total=int(by_member.get(str(member.id), {}).get("total") or 0),
                last_review_at=as_utc(by_member[str(member.id)]["last"]) if str(member.id) in by_member else None,
            )
            for member in members
        ],
        page=page,
        page_size=page_size,
        total=total,
    )


async def _load_staff_member(user_id: str) -> User:
    user = await User.get(PydanticObjectId(user_id)) if PydanticObjectId.is_valid(user_id) else None
    # Only staff accounts have a staff workspace; learner and admin ids are treated as unknown.
    if user is None or user.role_name != RoleName.STAFF:
        raise NotFoundError("Staff member not found.")
    return user


async def build_staff_workspace(user_id: str, admin: User, client: ClientInfo, *, now: datetime | None = None) -> StaffWorkspaceResponse:
    member = await _load_staff_member(user_id)
    member_id = str(member.id)
    now = now or utc_now()
    today = now.date()
    week = Window(7, now)
    reviewed = _reviewed_by(member_id)

    outcomes, weekly, days, speed, recent, actions, open_queue = await asyncio.gather(
        aggregate(MessageFeedback, [
            {"$match": reviewed},
            {"$group": {"_id": "$resolution", "n": {"$sum": 1}, "last": {"$max": "$reviewed_at"}}},
        ]),
        aggregate(MessageFeedback, [
            {"$match": {**reviewed, "reviewed_at": week.both()}},
            {"$group": {"_id": period("reviewed_at", week), "value": {"$sum": 1}}},
        ]),
        aggregate(MessageFeedback, [
            {"$match": {**reviewed, "reviewed_at": {"$gte": _naive(today - timedelta(days=STREAK_LOOKBACK_DAYS))}}},
            {"$group": {"_id": day_of("reviewed_at"), "n": {"$sum": 1}}},
        ]),
        # Reviews from the last 30 days; the rating-to-review wait is averaged in Python below.
        MessageFeedback.find({**reviewed, "reviewed_at": {"$gte": _naive(today - timedelta(days=29))}}).to_list(),
        MessageFeedback.find(reviewed).sort(-MessageFeedback.reviewed_at, -MessageFeedback.id).limit(RECENT_REVIEWS).to_list(),
        AuditLog.find(AuditLog.actor_user_id == member_id).sort(-AuditLog.created_at).limit(RECENT_ACTIONS).to_list(),
        count(MessageFeedback, {"value": _NEGATIVE, "resolution": None}),
    )

    by_outcome = {row["_id"]: row for row in outcomes}
    resolved = int(by_outcome.get(ReviewResolution.RESOLVED.value, {}).get("n") or 0)
    dismissed = int(by_outcome.get(ReviewResolution.DISMISSED.value, {}).get("n") or 0)
    lasts = [row["last"] for row in outcomes if row.get("last")]

    waits = [
        (as_utc(item.reviewed_at) - as_utc(item.created_at)).total_seconds()
        for item in speed
        if item.reviewed_at and item.created_at
    ]
    per_day = {row["_id"]: int(row["n"]) for row in days}
    active_days = {date.fromisoformat(key) for key, value in per_day.items() if value > 0}
    activity_start = today - timedelta(days=ACTIVITY_DAYS - 1)

    review_items, actors = await asyncio.gather(_review_items(recent), users_by_id({member_id}))

    # Viewing a staff member's work history is personal data access, so it is always audited.
    await record_audit(
        "admin.staff_workspace_viewed",
        actor_user_id=str(admin.id),
        target_type="user",
        target_id=member_id,
        ip_address=client.ip_address,
    )

    return StaffWorkspaceResponse(
        member=StaffMemberProfile(
            user_id=member_id,
            name=member.full_name,
            email=member.email,
            status=member.status,
            email_verified=member.email_verified,
            must_change_password=member.must_change_password,
            joined_at=as_utc(member.created_at),
            last_login_at=as_utc(member.last_login_at) if member.last_login_at else None,
        ),
        stats=StaffWorkStats(
            reviews_total=resolved + dismissed,
            resolved_total=resolved,
            dismissed_total=dismissed,
            week=split(weekly),
            avg_review_hours=round(sum(waits) / len(waits) / 3600, 1) if waits else None,
            last_review_at=as_utc(max(lasts)) if lasts else None,
            streak=compute_streak(active_days, today),
            open_queue=open_queue,
        ),
        activity=[
            ActivityDay(date=day, questions=per_day.get(day.isoformat(), 0))
            for day in (activity_start + timedelta(days=offset) for offset in range(ACTIVITY_DAYS))
        ],
        recent_reviews=review_items,
        recent_actions=[audit_entry(log, actors) for log in actions],
    )
