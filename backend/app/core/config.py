from functools import lru_cache
import secrets
from pydantic import Field, field_validator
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
    jwt_secret: str = Field(default="")
    jwt_access_expire_minutes: int = Field(default=15, ge=5, le=60)
    jwt_refresh_expire_days: int = Field(default=30, ge=1, le=90)
    daily_ai_question_limit: int = Field(default=50, ge=0)
    max_upload_size_mb: int = Field(default=100, ge=1, le=500)
    document_storage_path: str = "./data/documents"
    cors_origins: str = "http://localhost:3000"
    api_rate_limit_per_minute: int = Field(default=120, ge=1)
    auth_rate_limit_per_minute: int = Field(default=10, ge=1)
    rate_limit_fail_open: bool = False
    mongodb_min_pool_size: int = Field(default=10, ge=1, le=100)
    mongodb_max_pool_size: int = Field(default=100, ge=10, le=500)
    mongodb_wait_queue_timeout_ms: int = Field(default=5000, ge=100, le=30000)
    redis_max_connections: int = Field(default=200, ge=10, le=1000)
    qdrant_timeout_seconds: float = Field(default=10.0, ge=1.0, le=60.0)
    qdrant_max_retries: int = Field(default=2, ge=0, le=5)
    backend_workers: int = Field(default=4, ge=1, le=32)
    rag_top_k: int = 8
    rag_score_threshold: float = 0.35
    rag_max_context_chunks: int = 8
    rag_max_iterations: int = 2
    rag_grounding_threshold: float = 0.6
    default_language: str = "auto"
    supported_languages: str = "auto,en,hi,hinglish"

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        if not value:
            value = secrets.token_urlsafe(48)
        if len(value) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters")
        return value

@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
