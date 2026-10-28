from pydantic import BaseModel

from app.models.auth import RoleName


class StaffAccessResponse(BaseModel):
    success: bool = True
    role: RoleName


class StaffUsersResponse(StaffAccessResponse):
    message: str
