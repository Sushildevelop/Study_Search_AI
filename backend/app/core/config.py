from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_name: str = "StudySearch AI"
    app_version: str = "0.1.0"
    app_env: str = "development"
    debug: bool = False
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_database: str = "studysearch_ai"
    qdrant_url: str = "http://localhost:6333"
    qdrant_collection: str = "studysearch_ncert"
    redis_url: str = "redis://localhost:6379/0"
    openai_api_key: str = ""
    openai_chat_model: str = "gpt-5-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    youtube_api_key: str = ""
    youtube_timeout_seconds: float = 10.0
    youtube_cache_ttl_seconds: int = 900
    youtube_rate_limit_per_minute: int = 10
    jwt_secret: str = Field(default="change-this-secret-in-production")
    jwt_access_expire_minutes: int = 15
    jwt_refresh_expire_days: int = 30
    daily_ai_question_limit: int = Field(default=50, ge=0)
    max_upload_size_mb: int = 100
    document_storage_path: str = "./data/documents"
    cors_origins: str = "http://localhost:3000"
    rag_top_k: int = 8
    rag_score_threshold: float = 0.35
    rag_max_context_chunks: int = 8
    rag_max_iterations: int = 2
    rag_grounding_threshold: float = 0.6
    default_language: str = "auto"
    supported_languages: str = "en,hi,hinglish"

@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
