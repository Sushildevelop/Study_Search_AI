import hashlib
import re

from app.core.language import normalize_language
from app.core.config import settings
from app.youtube.client import YouTubeClient
from app.youtube.schemas import YouTubeRecommendation, YouTubeRecommendationResponse


class YouTubeRecommendationService:
    def __init__(self, client: YouTubeClient | None = None):
        self.client = client or YouTubeClient()

    @staticmethod
    def build_query(*, query: str, subject: str | None, class_level: int | None, language: str) -> str:
        terms = [query.strip()]
        if subject:
            terms.append(subject.strip())
        if class_level:
            terms.append(f"Class {class_level} NCERT")
        if language == "hi":
            terms.append("Hindi")
        elif language == "hinglish":
            terms.append("Hindi English")
        terms.append("educational")
        return " ".join(term for term in terms if term)

    @staticmethod
    def _score(title: str, description: str, query: str) -> float:
        haystack = f"{title} {description}".lower()
        tokens = {token for token in re.findall(r"[\\w-]+", query.lower()) if len(token) > 2}
        if not tokens:
            return 0.0
        return round(min(1.0, sum(token in haystack for token in tokens) / len(tokens)), 4)

    @staticmethod
    def _cache_key(query: str, subject: str | None, class_level: int | None, language: str, limit: int) -> str:
        raw = f"{query}|{subject}|{class_level}|{language}|{limit}"
        return "studysearch:youtube:" + hashlib.sha256(raw.encode()).hexdigest()

    async def recommend(self, *, query: str, subject: str | None, class_level: int | None, language: str, limit: int = 6) -> YouTubeRecommendationResponse:
        language = normalize_language(language).value
        cache_key = self._cache_key(query, subject, class_level, language, limit)
        redis = None
        try:
            from app.core.redis import connect_redis
            redis = await connect_redis()
            cached = await redis.get(cache_key)
            if cached:
                return YouTubeRecommendationResponse.model_validate_json(cached).model_copy(update={"cached": True})
        except Exception:
            redis = None

        search_query = self.build_query(query=query, subject=subject, class_level=class_level, language=language)
        items = await self.client.search_videos(query=search_query, language=language, max_results=max(limit * 2, 8))
        results: list[YouTubeRecommendation] = []
        seen: set[str] = set()
        for item in items:
            video_id = (item.get("id") or {}).get("videoId")
            snippet = item.get("snippet") or {}
            if not video_id or video_id in seen:
                continue
            title = (snippet.get("title") or "").strip()
            description = (snippet.get("description") or "").strip()
            channel_id = (snippet.get("channelId") or "").strip()
            channel_title = (snippet.get("channelTitle") or "").strip()
            published_at = snippet.get("publishedAt")
            if not all((title, channel_id, channel_title, published_at)):
                continue
            thumbnail = ((snippet.get("thumbnails") or {}).get("high") or {}).get("url")
            results.append(YouTubeRecommendation(
                video_id=video_id,
                title=title,
                description=description,
                channel_id=channel_id,
                channel_title=channel_title,
                published_at=published_at,
                thumbnail_url=thumbnail,
                video_url=f"https://www.youtube.com/watch?v={video_id}",
                embed_url=f"https://www.youtube.com/embed/{video_id}",
                relevance_score=self._score(title, description, query),
                reason="Matched the learning query and educational context.",
            ))
            seen.add(video_id)

        results.sort(key=lambda item: (-item.relevance_score, item.title.lower()))
        response = YouTubeRecommendationResponse(query=query, language=language, results=results[:limit], total=min(len(results), limit))
        if redis:
            try:
                await redis.setex(cache_key, settings.youtube_cache_ttl_seconds, response.model_dump_json())
            except Exception:
                pass
        return response
