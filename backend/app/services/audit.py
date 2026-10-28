import logging
from typing import Any

from app.models.auth import AuditLog

logger = logging.getLogger(__name__)


async def record_audit(
    action: str,
    *,
    actor_user_id: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    ip_address: str | None = None,
    **metadata: Any,
) -> None:
    """Persist a security-relevant event. Audit failures are logged, never surfaced to the caller."""
    try:
        await AuditLog(
            action=action,
            actor_user_id=actor_user_id,
            target_type=target_type,
            target_id=target_id,
            ip_address=ip_address,
            metadata=metadata,
        ).insert()
    except Exception:
        logger.exception("Failed to record audit event %s", action)
