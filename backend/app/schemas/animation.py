from pydantic import BaseModel, Field

from app.animation.schemas import AnimationSpecification, AnimationType
from app.core.language import SupportedLanguage


class AnimationGenerateRequest(BaseModel):
    topic: str = Field(min_length=2, max_length=300)
    learning_objective: str = Field(min_length=5, max_length=500)
    language: SupportedLanguage = SupportedLanguage.ENGLISH
    animation_type: AnimationType = AnimationType.DIAGRAM
    duration_seconds: float = Field(default=8, ge=1, le=60)
    source_content: str | None = Field(default=None, max_length=8000)


class AnimationGenerateResponse(BaseModel):
    success: bool = True
    specification: AnimationSpecification
    renderer_payload: dict
