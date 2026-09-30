from fastapi import APIRouter, Depends, Query

from app.api.dependencies import current_user
from app.models.auth import User
from app.models.usage import DailyUserUsage
from app.schemas.usage import UsageHistoryResponse, UsageStatusResponse
from app.services.usage import UsageService

router = APIRouter(prefix="/usage", tags=["Usage"])
usage_service = UsageService()


@router.get("/me", response_model=UsageStatusResponse)
async def get_my_usage(user: User = Depends(current_user)):
    return await usage_service.status(user)


@router.get("/history", response_model=UsageHistoryResponse)
async def get_my_usage_history(
    user: User = Depends(current_user),
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=1, le=100),
):
    query = DailyUserUsage.find(DailyUserUsage.user_id == str(user.id)).sort(-DailyUserUsage.usage_date)
    total = await query.count()
    items = await query.skip((page - 1) * page_size).limit(page_size).to_list()
    return UsageHistoryResponse(
        items=[
            {"usage_date": item.usage_date.isoformat(), "used": item.ai_questions_used, "limit": item.ai_question_limit}
            for item in items
        ],
        page=page,
        page_size=page_size,
        total=total,
    )
