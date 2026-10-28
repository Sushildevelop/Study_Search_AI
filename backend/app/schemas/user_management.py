from typing import Literal

from pydantic import BaseModel

from app.models.auth import RoleName, UserStatus
from app.schemas.auth import FullName, Language, NewPassword, NormalizedEmail, UserResponse


class UserAdminUpdate(BaseModel):
    role: RoleName | None = None
    status: UserStatus | None = None
    full_name: FullName | None = None
    language: Language | None = None


class UserListResponse(BaseModel):
    items: list[UserResponse]
    page: int
    page_size: int
    total: int


class StaffCreateRequest(BaseModel):
    email: NormalizedEmail
    full_name: FullName
    role: Literal[RoleName.STAFF, RoleName.ADMIN] = RoleName.STAFF
    # Leave empty to generate a temporary password; the account must change it at first sign-in either way.
    password: NewPassword | None = None
    language: Language = "en"


class StaffCreateResponse(BaseModel):
    user: UserResponse
    # Returned only when the server generated the password, so an admin can hand it over if email is not configured.
    temporary_password: str | None = None
