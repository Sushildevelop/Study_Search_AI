from datetime import datetime
from enum import Enum

from beanie import Document
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.core.clock import as_utc, utc_now


class UserStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    SUSPENDED = "suspended"
    PENDING_VERIFICATION = "pending_verification"


class RoleName(str, Enum):
    CUSTOMER = "CUSTOMER"
    STAFF = "STAFF"
    ADMIN = "ADMIN"


class OtpPurpose(str, Enum):
    EMAIL_VERIFICATION = "email_verification"
    PASSWORD_RESET = "password_reset"


def _expires_ttl_index() -> IndexModel:
    """MongoDB removes the document once ``expires_at`` has passed."""
    return IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0)


class User(Document):
    email: str
    password_hash: str
    full_name: str
    status: UserStatus = UserStatus.PENDING_VERIFICATION
    role_name: RoleName = RoleName.CUSTOMER
    email_verified: bool = False
    email_verified_at: datetime | None = None
    language: str = "en"
    must_change_password: bool = False
    password_changed_at: datetime | None = None
    failed_login_attempts: int = 0
    locked_until: datetime | None = None
    last_login_at: datetime | None = None
    created_by: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "users"
        indexes = [
            IndexModel([("email", ASCENDING)], unique=True),
            "role_name",
            "status",
            IndexModel([("created_at", DESCENDING)]),
        ]

    @property
    def is_active(self) -> bool:
        return self.status == UserStatus.ACTIVE

    @property
    def is_locked(self) -> bool:
        return self.locked_until is not None and as_utc(self.locked_until) > utc_now()

    def touch(self) -> None:
        self.updated_at = utc_now()


class UserSession(Document):
    """One signed-in device. Refresh tokens rotate within a session; the session id stays stable."""

    session_id: str
    user_id: str
    user_agent: str | None = None
    ip_address: str | None = None
    expires_at: datetime
    last_used_at: datetime = Field(default_factory=utc_now)
    revoked_at: datetime | None = None
    revoke_reason: str | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "user_sessions"
        indexes = [
            IndexModel([("session_id", ASCENDING)], unique=True),
            "user_id",
            _expires_ttl_index(),
        ]

    @property
    def is_active(self) -> bool:
        return self.revoked_at is None and as_utc(self.expires_at) > utc_now()


class RefreshToken(Document):
    session_id: str
    user_id: str
    token_hash: str
    expires_at: datetime
    used_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "refresh_tokens"
        indexes = [
            IndexModel([("token_hash", ASCENDING)], unique=True),
            "session_id",
            _expires_ttl_index(),
        ]


class OneTimeCode(Document):
    user_id: str
    purpose: OtpPurpose
    code_hash: str
    attempts: int = 0
    expires_at: datetime
    consumed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "one_time_codes"
        indexes = [
            IndexModel([("user_id", ASCENDING), ("purpose", ASCENDING), ("created_at", DESCENDING)]),
            _expires_ttl_index(),
        ]


class PasswordResetToken(Document):
    user_id: str
    token_hash: str
    expires_at: datetime
    used_at: datetime | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "password_reset_tokens"
        indexes = [
            IndexModel([("token_hash", ASCENDING)], unique=True),
            "user_id",
            _expires_ttl_index(),
        ]


class AuditLog(Document):
    actor_user_id: str | None = None
    action: str
    target_type: str | None = None
    target_id: str | None = None
    metadata: dict = Field(default_factory=dict)
    ip_address: str | None = None
    created_at: datetime = Field(default_factory=utc_now)

    class Settings:
        name = "audit_logs"
        indexes = ["actor_user_id", "action", "target_id", IndexModel([("created_at", DESCENDING)])]
