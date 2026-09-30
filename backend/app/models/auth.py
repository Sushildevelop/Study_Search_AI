from datetime import datetime
from enum import Enum

from beanie import Document
from pydantic import Field


class UserStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    SUSPENDED = "suspended"
    PENDING_VERIFICATION = "pending_verification"


class RoleName(str, Enum):
    CUSTOMER = "CUSTOMER"
    STAFF = "STAFF"
    ADMIN = "ADMIN"


class Permission(Document):
    key: str
    description: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "permissions"
        indexes = ["key"]


class Role(Document):
    name: RoleName
    permission_keys: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "roles"
        indexes = ["name"]


class User(Document):
    email: str
    password_hash: str
    full_name: str
    status: UserStatus = UserStatus.ACTIVE
    role_name: RoleName = RoleName.CUSTOMER
    email_verified: bool = False
    language: str = "en"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "users"
        indexes = ["email", "role_name", "status"]


class UserSession(Document):
    session_id: str
    user_id: str
    user_agent: str | None = None
    ip_address: str | None = None
    expires_at: datetime
    revoked_at: datetime | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "user_sessions"
        indexes = ["session_id", "user_id", "expires_at"]


class RefreshTokenSession(Document):
    session_id: str
    token_family_id: str
    user_id: str
    token_hash: str
    expires_at: datetime
    revoked_at: datetime | None = None
    replaced_by_hash: str | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "refresh_token_sessions"
        indexes = ["session_id", "token_family_id", "user_id", "expires_at"]


class EmailVerificationToken(Document):
    user_id: str
    token_hash: str
    expires_at: datetime
    used_at: datetime | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "email_verification_tokens"
        indexes = ["user_id", "token_hash", "expires_at"]


class PasswordResetToken(Document):
    user_id: str
    token_hash: str
    expires_at: datetime
    used_at: datetime | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "password_reset_tokens"
        indexes = ["user_id", "token_hash", "expires_at"]


class AuditLog(Document):
    actor_user_id: str | None = None
    action: str
    target_type: str | None = None
    target_id: str | None = None
    metadata: dict = Field(default_factory=dict)
    ip_address: str | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "audit_logs"
        indexes = ["actor_user_id", "action", "target_id", "created_at"]
