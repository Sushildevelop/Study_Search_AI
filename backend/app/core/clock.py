from datetime import datetime, timezone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """MongoDB returns naive datetimes that are implicitly UTC; make them comparable with aware ones."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
