from fastapi import APIRouter,Depends,HTTPException
from app.api.dependencies import current_user
from app.animation.generator import AnimationGenerationError
from app.schemas.animation import AnimationGenerateRequest,AnimationGenerateResponse
from app.animation.service import AnimationService
router=APIRouter(prefix="/animations",tags=["animations"])
@router.post("/specifications",response_model=AnimationGenerateResponse)
async def generate_animation(data:AnimationGenerateRequest,current_user=Depends(current_user)):
    del current_user
    try:
        spec,payload=await AnimationService().generate(topic=data.topic,learning_objective=data.learning_objective,language=data.language.value,animation_type=data.animation_type.value,duration_seconds=data.duration_seconds,source_content=data.source_content)
        return AnimationGenerateResponse(specification=spec,renderer_payload=payload)
    except AnimationGenerationError as exc: raise HTTPException(502,"Unable to generate a valid animation specification") from exc
