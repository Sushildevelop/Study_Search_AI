from fastapi import APIRouter

router = APIRouter(tags=["Health"])

@router.get("/health")
async def health() -> dict[str, object]:
    return {"success": True, "status": "ok", "service": "studysearch-api"}
