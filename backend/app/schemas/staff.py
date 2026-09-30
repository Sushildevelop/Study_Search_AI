from pydantic import BaseModel


class StaffStatusResponse(BaseModel):
    success: bool
    role: str
    capabilities: list[str]
