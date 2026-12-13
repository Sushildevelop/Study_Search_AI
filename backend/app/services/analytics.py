"""Query helpers shared by the admin, staff and learner dashboards.

Days are UTC, matching how daily AI quotas are counted. A :class:`Window` is the selected range plus the
same-length range before it, so every figure can be shown with its change.
"""

from datetime import datetime, timedelta, timezone
from typing import Any

from app.core.clock import as_utc
from app.models.usage import AIUsageStatus
from app.schemas.admin import Comparison

# Questions that count: reserved (in flight) and completed. Failed questions are refunded to the quota.
COUNTED_USAGE = [AIUsageStatus.RESERVED.value, AIUsageStatus.COMPLETED.value]


class Window:
    """The selected range [start, end) and the comparison range [previous_start, start).

    Query bounds are naive UTC, the form MongoDB stores and returns datetimes in; ``now`` stays aware.
    """

    def __init__(self, days: int, now: datetime) -> None:
        self.now = as_utc(now)
        self.days = days
        self.start_day = self.now.date() - timedelta(days=days - 1)
        self.end = self.now.astimezone(timezone.utc).replace(tzinfo=None)
        self.start = datetime.combine(self.start_day, datetime.min.time())
        self.previous_start = self.start - timedelta(days=days)

    def current(self) -> dict[str, datetime]:
        return {"$gte": self.start, "$lt": self.end}

    def previous(self) -> dict[str, datetime]:
        return {"$gte": self.previous_start, "$lt": self.start}

    def both(self) -> dict[str, datetime]:
        return {"$gte": self.previous_start, "$lt": self.end}

    def days_list(self) -> list[str]:
        return [(self.start_day + timedelta(days=offset)).isoformat() for offset in range(self.days)]


async def aggregate(model: Any, pipeline: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return await model.get_motor_collection().aggregate(pipeline).to_list(None)


async def count(model: Any, query: dict[str, Any]) -> int:
    return await model.get_motor_collection().count_documents(query)


def day_of(field: str) -> dict[str, Any]:
    """Groups by UTC calendar day: "2026-10-30"."""
    return {"$dateToString": {"format": "%Y-%m-%d", "date": f"${field}"}}


def period(field: str, window: Window) -> dict[str, Any]:
    """Labels a document "current" or "previous" for a match over ``window.both()``."""
    return {"$cond": [{"$gte": [f"${field}", window.start]}, "current", "previous"]}


def split(rows: list[dict[str, Any]], value: str = "value") -> Comparison:
    """Rows grouped by ``_id: "current" | "previous"`` → a Comparison."""
    by_period = {row["_id"]: int(row.get(value) or 0) for row in rows}
    return Comparison(current=by_period.get("current", 0), previous=by_period.get("previous", 0))


def ratio(part: int, whole: int) -> float | None:
    return round(part / whole, 4) if whole else None
