from fastapi import APIRouter, status

router = APIRouter(tags=["Health"])


@router.get("/health", status_code=status.HTTP_200_OK)
async def health() -> dict[str, object]:
    return {"success": True, "status": "ok", "service": "studysearch-api"}
