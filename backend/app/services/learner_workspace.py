"""An admin's read-only view of one learner's workspace: the same dashboard the learner sees, built for them.

The learner's own dashboard (``GET /usage/insights``) is scoped by the signed-in user. This module builds the same
data for a learner chosen by id, so admins can see exactly what that learner sees without signing in as them.
"""

import asyncio

from beanie import PydanticObjectId

from app.core.clock import as_utc, utc_now
from app.core.exceptions import NotFoundError
from app.models.auth import RoleName, User
from app.models.billing import Subscription
from app.schemas.insights import LearnerWorkspaceProfile, LearnerWorkspaceResponse
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.learning_insights import build_insights
from app.services.usage import UsageService

_usage = UsageService()


async def _load_learner(user_id: str) -> User:
    user = await User.get(PydanticObjectId(user_id)) if PydanticObjectId.is_valid(user_id) else None
    # Only learner accounts have a learner workspace; staff and admin ids are treated as unknown.
    if user is None or user.role_name != RoleName.CUSTOMER:
        raise NotFoundError("Learner not found.")
    return user


async def build_learner_workspace(user_id: str, admin: User, client: ClientInfo) -> LearnerWorkspaceResponse:
    learner = await _load_learner(user_id)
    learner_id = str(learner.id)
    naive_now = utc_now().replace(tzinfo=None)

    insights, usage, subscription = await asyncio.gather(
        build_insights(learner),
        _usage.status(learner),
        Subscription.find_one({"user_id": learner_id, "access_until": {"$gt": naive_now}}),
    )

    # Viewing a learner's activity and chat titles is personal data access, so it is always audited.
    await record_audit(
        "admin.learner_workspace_viewed",
        actor_user_id=str(admin.id),
        target_type="user",
        target_id=learner_id,
        ip_address=client.ip_address,
    )

    return LearnerWorkspaceResponse(
        learner=LearnerWorkspaceProfile(
            user_id=learner_id,
            name=learner.full_name,
            email=learner.email,
            status=learner.status,
            plan="pro" if subscription else "free",
            language=learner.language,
            email_verified=learner.email_verified,
            joined_at=as_utc(learner.created_at),
            last_login_at=as_utc(learner.last_login_at) if learner.last_login_at else None,
        ),
        insights=insights,
        usage=usage,
    )
