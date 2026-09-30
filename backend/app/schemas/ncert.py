from pydantic import BaseModel, Field


class NCERTBookCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    code: str = Field(min_length=2, max_length=80)
    class_level: int = Field(ge=1, le=12)
    subject: str = Field(min_length=2, max_length=100)
    language: str = Field(min_length=2, max_length=20)
    edition: str | None = Field(default=None, max_length=50)
    publication_year: int | None = Field(default=None, ge=1900, le=2100)
    source_name: str = Field(default="NCERT", max_length=100)
    source_url: str | None = None
    description: str | None = None
    version: str = Field(min_length=1, max_length=50)


class NCERTBookUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = None
    edition: str | None = Field(default=None, max_length=50)
    publication_year: int | None = Field(default=None, ge=1900, le=2100)
    status: str | None = None
    is_current_version: bool | None = None


class NCERTBookResponse(BaseModel):
    id: str
    name: str
    code: str
    class_level: int
    subject: str
    language: str
    version: str
    status: str
    is_current_version: bool


class NCERTListResponse(BaseModel):
    items: list[NCERTBookResponse]
    page: int
    page_size: int
    total: int
