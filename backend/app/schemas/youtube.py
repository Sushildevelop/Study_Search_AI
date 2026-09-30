from pydantic import BaseModel, Field
from app.core.language import SupportedLanguage


class YouTubeRecommendationRequest(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    subject: str | None = Field(default=None, max_length=100)
    class_level: int | None = Field(default=None, ge=1, le=12)
    language: SupportedLanguage = SupportedLanguage.AUTO
    limit: int = Field(default=6, ge=1, le=12)
