from typing import Any
import httpx
from app.core.config import settings


class YouTubeAPIError(RuntimeError):
    pass


class YouTubeClient:
    base_url = "https://www.googleapis.com/youtube/v3"

    def __init__(self, client: httpx.AsyncClient | None = None):
        self.client = client

    async def search_videos(self, *, query: str, language: str, max_results: int = 10) -> list[dict[str, Any]]:
        if not settings.youtube_api_key:
            raise YouTubeAPIError("YouTube API key is not configured")
        params = {
            "key": settings.youtube_api_key,
            "part": "snippet",
            "q": query,
            "type": "video",
            "maxResults": min(max_results, 25),
            "videoEmbeddable": "true",
            "videoCategoryId": "27",
            "safeSearch": "strict",
            "order": "relevance",
        }
        if language in {"en", "hi"}:
            params["relevanceLanguage"] = language
        owned_client = self.client is None
        client = self.client or httpx.AsyncClient(timeout=settings.youtube_timeout_seconds)
        try:
            response = await client.get(f"{self.base_url}/search", params=params)
            response.raise_for_status()
            payload = response.json()
            return payload.get("items", [])
        except (httpx.HTTPError, ValueError) as exc:
            raise YouTubeAPIError("YouTube search request failed") from exc
        finally:
            if owned_client:
                await client.aclose()
