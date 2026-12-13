from fastapi import APIRouter, Depends, HTTPException

from app.animation.generator import AnimationGenerationError
from app.animation.service import AnimationService
from app.api.dependencies import require_permission
from app.models.auth import User
from app.schemas.animation import AnimationGenerateRequest, AnimationGenerateResponse

router = APIRouter(prefix="/animations", tags=["animations"])


@router.post("/specifications", response_model=AnimationGenerateResponse)
async def generate_animation(data: AnimationGenerateRequest, _: User = Depends(require_permission("content:manage"))):
    """Legacy coordinate-based scene specifications, kept for content tooling.

    Admin-only: it calls the model without the per-learner daily quota. Students get animated explanations
    through ``POST /chat/messages/{id}/explainer``, which is grounded, cached and metered.
    """
    try:
        spec, payload = await AnimationService().generate(
            topic=data.topic,
            learning_objective=data.learning_objective,
            language=data.language.value,
            animation_type=data.animation_type.value,
            duration_seconds=data.duration_seconds,
            source_content=data.source_content,
        )
    except AnimationGenerationError as exc:
        raise HTTPException(502, "Unable to generate a valid animation specification") from exc
    return AnimationGenerateResponse(specification=spec, renderer_payload=payload)
