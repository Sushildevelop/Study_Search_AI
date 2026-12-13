"""Role-based permissions. The FastAPI dependency that enforces them is ``app.api.dependencies.require_permission``."""

from app.models.auth import RoleName

_CUSTOMER = frozenset({"chat:use", "profile:read", "profile:update"})
_STAFF = _CUSTOMER | {"users:read", "content:read", "reports:read", "billing:read", "reviews:manage"}
_ADMIN = _STAFF | {
    "users:manage", "content:manage", "reports:manage", "system:read", "system:manage", "roles:manage", "billing:manage",
}

ROLE_PERMISSIONS: dict[RoleName, frozenset[str]] = {
    RoleName.CUSTOMER: _CUSTOMER,
    RoleName.STAFF: frozenset(_STAFF),
    RoleName.ADMIN: frozenset(_ADMIN),
}


def has_permission(role: RoleName, permission: str) -> bool:
    return permission in ROLE_PERMISSIONS.get(role, frozenset())
