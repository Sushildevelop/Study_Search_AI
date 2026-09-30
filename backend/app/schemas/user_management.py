from pydantic import BaseModel, Field

from app.models.auth import RoleName, UserStatus


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: RoleName
    status: UserStatus
    email_verified: bool
    language: str

    @classmethod
    def from_user(cls, user):
        return cls(
            id=str(user.id), email=user.email, full_name=user.full_name,
            role=user.role_name, status=user.status,
            email_verified=user.email_verified, language=user.language,
        )


class UserAdminUpdate(BaseModel):
    role: RoleName | None = None
    status: UserStatus | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    language: str | None = Field(default=None, min_length=2, max_length=10)


class UserListResponse(BaseModel):
    items: list[UserResponse]
    page: int
    page_size: int
    total: int
