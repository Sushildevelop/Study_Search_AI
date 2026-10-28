from datetime import datetime
import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, EmailStr, Field, StringConstraints, model_validator

from app.core.config import settings
from app.models.auth import OtpPurpose, RoleName, User, UserStatus

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128


def _normalize_email(value: str) -> str:
    return value.strip().lower()


def _validate_password(value: str) -> str:
    if value.strip() != value:
        raise ValueError("Password must not start or end with whitespace")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValueError("Password must contain at least one letter and one number")
    return value


def _validate_full_name(value: str) -> str:
    value = " ".join(value.split())
    if len(value) < 2:
        raise ValueError("Name must be at least 2 characters")
    return value


def _validate_language(value: str) -> str:
    if value not in settings.supported_language_list:
        raise ValueError(f"Language must be one of: {', '.join(settings.supported_language_list)}")
    return value


NormalizedEmail = Annotated[EmailStr, AfterValidator(_normalize_email)]
NewPassword = Annotated[
    str,
    StringConstraints(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH),
    AfterValidator(_validate_password),
]
FullName = Annotated[str, StringConstraints(max_length=120), AfterValidator(_validate_full_name)]
Language = Annotated[str, AfterValidator(_validate_language)]
OtpCode = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{4,8}$")]


class RegisterRequest(BaseModel):
    email: NormalizedEmail
    password: NewPassword
    full_name: FullName


class LoginRequest(BaseModel):
    email: NormalizedEmail
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class EmailRequest(BaseModel):
    email: NormalizedEmail


class OtpSendRequest(BaseModel):
    email: NormalizedEmail
    purpose: OtpPurpose


class VerifyEmailRequest(BaseModel):
    email: NormalizedEmail
    code: OtpCode


class PasswordResetCodeRequest(BaseModel):
    email: NormalizedEmail
    code: OtpCode


class PasswordResetRequest(BaseModel):
    reset_token: str = Field(min_length=16, max_length=256)
    new_password: NewPassword


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)
    new_password: NewPassword

    @model_validator(mode="after")
    def passwords_differ(self) -> "ChangePasswordRequest":
        if self.current_password == self.new_password:
            raise ValueError("New password must be different from the current password")
        return self


class ProfileUpdateRequest(BaseModel):
    full_name: FullName | None = None
    language: Language | None = None


class UserResponse(BaseModel):
    id: str
    # Plain str on responses: emails were validated on input, and re-validating stored data here would turn a
    # stricter email-validator release into a 500 for existing accounts.
    email: str
    full_name: str
    role: RoleName
    status: UserStatus
    email_verified: bool
    language: str
    must_change_password: bool = False
    created_at: datetime | None = None
    last_login_at: datetime | None = None

    @classmethod
    def from_user(cls, user: User) -> "UserResponse":
        return cls(
            id=str(user.id),
            email=user.email,
            full_name=user.full_name,
            role=user.role_name,
            status=user.status,
            email_verified=user.email_verified,
            language=user.language,
            must_change_password=user.must_change_password,
            created_at=user.created_at,
            last_login_at=user.last_login_at,
        )


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class MessageResponse(BaseModel):
    message: str


class RegisterResponse(BaseModel):
    message: str
    email: str
    verification_required: bool = True


class PasswordResetTokenResponse(BaseModel):
    reset_token: str
    expires_in: int


class ChangePasswordResponse(BaseModel):
    message: str
    user: UserResponse


class SessionResponse(BaseModel):
    id: str
    user_agent: str | None
    ip_address: str | None
    created_at: datetime
    last_used_at: datetime
    expires_at: datetime
    current: bool
