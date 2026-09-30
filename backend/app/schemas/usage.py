from datetime import datetime

from pydantic import BaseModel, Field


class UsageStatusResponse(BaseModel):
    used: int = Field(ge=0)
    limit: int = Field(ge=0)
    remaining: int = Field(ge=0)
    reset_at: datetime


class UsageHistoryItem(BaseModel):
    usage_date: str
    used: int
    limit: int


class UsageHistoryResponse(BaseModel):
    items: list[UsageHistoryItem]
    page: int
    page_size: int
    total: int
