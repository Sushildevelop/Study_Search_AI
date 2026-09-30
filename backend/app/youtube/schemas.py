from datetime import datetime
from pydantic import BaseModel, Field, HttpUrl


class YouTubeRecommendation(BaseModel):
    video_id: str
    title: str
    description: str = ""
    channel_id: str
    channel_title: str
    published_at: datetime
    thumbnail_url: HttpUrl | None = None
    video_url: HttpUrl
    embed_url: HttpUrl
    relevance_score: float = Field(ge=0.0, le=1.0)
    reason: str


class YouTubeRecommendationResponse(BaseModel):
    query: str
    language: str
    results: list[YouTubeRecommendation]
    cached: bool = False
    total: int
