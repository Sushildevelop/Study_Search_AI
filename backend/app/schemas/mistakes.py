from datetime import datetime

from pydantic import BaseModel


class CheckAllowanceResponse(BaseModel):
    used: int
    limit: int
    remaining: int
    reset_at: datetime
    # Staff and admin accounts are not metered.
    unlimited: bool = False


class MistakeCheckSummary(BaseModel):
    id: str
    status: str
    title: str | None = None
    subject: str | None = None
    class_level: int | None = None
    score: int | None = None
    finding_count: int = 0
    page_count: int
    created_at: datetime


class MistakeCheckResponse(MistakeCheckSummary):
    language: str
    page_sizes: list[dict]
    report: dict | None = None
    error: str | None = None
    # True when identical files were checked before and the stored report was returned at no cost.
    cached: bool = False
    allowance: CheckAllowanceResponse | None = None


class MistakeCheckListResponse(BaseModel):
    items: list[MistakeCheckSummary]
    page: int
    page_size: int
    total: int


class PageImageResponse(BaseModel):
    page: int
    data_url: str


class FindingFeedbackRequest(BaseModel):
    disputed: bool
