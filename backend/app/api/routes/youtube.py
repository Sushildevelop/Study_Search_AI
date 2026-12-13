from fastapi import APIRouter, Depends, HTTPException
from app.api.dependencies import current_user
from app.core.config import settings
from app.core.language import normalize_language
from app.core.redis import connect_redis
from app.schemas.youtube import YouTubeRecommendationRequest
from app.youtube.client import YouTubeAPIError
from app.youtube.service import YouTubeRecommendationService

router = APIRouter(prefix="/youtube", tags=["youtube"])


@router.post("/recommendations")
async def recommendations(data: YouTubeRecommendationRequest, current_user=Depends(current_user)):
    try:
        redis = await connect_redis()
        key = f"studysearch:youtube:rate:{current_user.id}"
        # INCR and EXPIRE in one transaction: a failure between them would leave a counter that never
        # expires and block the learner for good. NX keeps the window fixed.
        async with redis.pipeline(transaction=True) as pipe:
            count, _ = await pipe.incr(key).expire(key, 60, nx=True).execute()
        if count > settings.youtube_rate_limit_per_minute:
            raise HTTPException(status_code=429, detail="YouTube recommendation rate limit exceeded. Try again shortly.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Recommendation service is temporarily unavailable.") from exc

    language = normalize_language(data.language)
    if language.value == "auto":
        language = normalize_language(current_user.language)
        if language.value == "auto":
            language = normalize_language("en")
    try:
        response = await YouTubeRecommendationService().recommend(
            query=data.query,
            subject=data.subject,
            class_level=data.class_level,
            language=language.value,
            limit=data.limit,
        )
        return {"success": True, **response.model_dump(mode="json")}
    except YouTubeAPIError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
