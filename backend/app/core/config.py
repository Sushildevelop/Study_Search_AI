from functools import lru_cache
import logging
import secrets
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_name: str = "StudySearch AI"
    app_version: str = "0.1.0"
    # Anything other than "production" relaxes production-only checks, so the value is validated, not free text.
    app_env: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    frontend_url: str = "http://localhost:3000"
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

    # Tokens and browser session
    jwt_secret: str = Field(default="")
    jwt_access_expire_minutes: int = Field(default=15, ge=5, le=60)
    jwt_refresh_expire_days: int = Field(default=30, ge=1, le=90)
    auth_cookie_name: str = "refresh_token"
    auth_cookie_path: str = "/api/v1/auth"
    auth_cookie_domain: str | None = None
    auth_cookie_samesite: Literal["lax", "strict", "none"] = "strict"
    auth_cookie_secure: bool | None = None

    # Account protection
    login_max_failed_attempts: int = Field(default=5, ge=3, le=20)
    login_lockout_minutes: int = Field(default=15, ge=1, le=1440)
    otp_length: int = Field(default=6, ge=4, le=8)
    otp_expire_minutes: int = Field(default=10, ge=2, le=60)
    otp_max_attempts: int = Field(default=5, ge=1, le=10)
    otp_resend_cooldown_seconds: int = Field(default=60, ge=10, le=600)
    otp_max_per_hour: int = Field(default=5, ge=1, le=50)
    password_reset_token_expire_minutes: int = Field(default=15, ge=5, le=60)

    # Outgoing email
    email_backend: Literal["console", "smtp"] = "console"
    email_from: str = "StudySearch AI <no-reply@studysearch.local>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_starttls: bool = True
    smtp_use_ssl: bool = False
    smtp_timeout_seconds: float = 10.0

    # Daily AI question limit of the free plan; the Pro plan uses ``pro_daily_ai_question_limit``.
    daily_ai_question_limit: int = Field(default=50, ge=0)
    pro_daily_ai_question_limit: int = Field(default=500, ge=0)

    # Billing (Razorpay subscriptions). Billing is disabled until the key, secret, webhook secret and plan id are set.
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    razorpay_pro_plan_id: str = ""
    razorpay_api_base_url: str = "https://api.razorpay.com/v1"
    razorpay_timeout_seconds: float = Field(default=15.0, ge=1.0, le=60.0)
    billing_currency: Literal["INR"] = "INR"
    billing_pro_amount_paise: int = Field(default=10000, ge=100)
    billing_trial_days: int = Field(default=7, ge=0, le=90)
    # Extra access after a period ends while Razorpay renews the charge or retries a failed one.
    billing_grace_hours: int = Field(default=48, ge=0, le=240)
    billing_checkout_expire_minutes: int = Field(default=60, ge=15, le=1440)
    # Billing cycles before Razorpay completes the subscription (120 monthly cycles = 10 years).
    billing_subscription_total_count: int = Field(default=120, ge=1, le=1200)
    billing_reconcile_interval_minutes: int = Field(default=30, ge=1, le=1440)
    billing_webhook_retention_days: int = Field(default=90, ge=7, le=730)

    # --- Mistake detector. Per check: one vision call, free deterministic checks, one text-only review call. ---
    # Vision-capable model that reads answer photos; empty uses OPENAI_CHAT_MODEL.
    openai_vision_model: str = ""
    mistake_daily_free_checks: int = Field(default=3, ge=0)
    mistake_daily_pro_checks: int = Field(default=25, ge=0)
    mistake_max_pages: int = Field(default=4, ge=1, le=10)
    mistake_max_upload_mb: int = Field(default=12, ge=1, le=50)
    mistake_storage_path: str = "./data/mistakes"
    # Uploaded pages and reports are deleted after this many days.
    mistake_retention_days: int = Field(default=30, ge=1, le=365)

    max_upload_size_mb: int = Field(default=100, ge=1, le=500)
    document_storage_path: str = "./data/documents"
    cors_origins: str = "http://localhost:3000"
    api_rate_limit_per_minute: int = Field(default=120, ge=1)
    auth_rate_limit_per_minute: int = Field(default=10, ge=1)
    rate_limit_fail_open: bool = False
    trust_proxy_headers: bool = False
    mongodb_min_pool_size: int = Field(default=10, ge=1, le=100)
    mongodb_max_pool_size: int = Field(default=100, ge=10, le=500)
    mongodb_wait_queue_timeout_ms: int = Field(default=5000, ge=100, le=30000)
    redis_max_connections: int = Field(default=200, ge=10, le=1000)
    qdrant_timeout_seconds: float = Field(default=10.0, ge=1.0, le=60.0)
    backend_workers: int = Field(default=4, ge=1, le=32)
    # --- RAG retrieval. Defaults are starting points: calibrate them with `python -m app.cli rag-eval`. ---
    # Passages kept after fusion and handed to context selection.
    rag_top_k: int = Field(default=8, ge=1, le=50)
    # Dense (vector) candidates fetched before fusion, and the minimum cosine similarity they must reach.
    rag_dense_candidates: int = Field(default=30, ge=1, le=200)
    rag_score_threshold: float = Field(default=0.25, ge=0.0, le=1.0)
    # Lexical (MongoDB text index) candidates; catches exact technical terms embeddings blur. 0 disables it.
    rag_lexical_candidates: int = Field(default=20, ge=0, le=200)
    # Reciprocal Rank Fusion constant: higher flattens the influence of rank position.
    rag_rrf_k: int = Field(default=60, ge=1, le=1000)
    # Passages and approximate tokens of evidence sent to the model.
    rag_max_context_chunks: int = Field(default=8, ge=1, le=50)
    rag_context_token_budget: int = Field(default=3000, ge=200, le=32000)
    # Retrieval attempts per question (each retry widens the search) and the evidence grade needed to stop.
    rag_max_iterations: int = Field(default=2, ge=1, le=5)
    rag_grounding_threshold: float = Field(default=0.6, ge=0.0, le=1.0)
    # Previous chat turns used to resolve follow-up questions ("explain it more simply").
    rag_history_turns: int = Field(default=3, ge=0, le=10)
    rag_answer_max_tokens: int = Field(default=900, ge=100, le=4000)

    # --- Chunking. Changing these requires re-ingesting documents; the version is stored on every chunk. ---
    chunk_parent_max_words: int = Field(default=220, ge=40, le=2000)
    chunk_child_max_words: int = Field(default=90, ge=20, le=1000)
    chunk_child_overlap_words: int = Field(default=15, ge=0, le=200)
    default_language: str = "auto"
    supported_languages: str = "auto,en,hi,hinglish"

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def cookie_secure(self) -> bool:
        return self.is_production if self.auth_cookie_secure is None else self.auth_cookie_secure

    @property
    def billing_enabled(self) -> bool:
        return all(
            (self.razorpay_key_id, self.razorpay_key_secret, self.razorpay_webhook_secret, self.razorpay_pro_plan_id)
        )

    @property
    def supported_language_list(self) -> list[str]:
        return [item.strip() for item in self.supported_languages.split(",") if item.strip()]

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if not self.jwt_secret:
            if self.is_production:
                raise ValueError("JWT_SECRET is required in production")
            # Every worker process would generate its own secret, so tokens only survive a single-process dev server.
            logger.warning("JWT_SECRET is not set; using an ephemeral secret. Sessions will not survive restarts.")
            self.jwt_secret = secrets.token_urlsafe(48)
        if len(self.jwt_secret) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters")
        if self.auth_cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("AUTH_COOKIE_SAMESITE=none requires secure cookies")
        if "*" in self.cors_origin_list:
            # Browsers reject a wildcard origin on credentialed requests, and it would trust every site.
            raise ValueError("CORS_ORIGINS must list explicit origins; '*' is not allowed with cookies")
        if self.chunk_child_overlap_words >= self.chunk_child_max_words:
            raise ValueError("CHUNK_CHILD_OVERLAP_WORDS must be smaller than CHUNK_CHILD_MAX_WORDS")
        if self.chunk_child_max_words > self.chunk_parent_max_words:
            raise ValueError("CHUNK_CHILD_MAX_WORDS must not exceed CHUNK_PARENT_MAX_WORDS")
        if self.mongodb_min_pool_size > self.mongodb_max_pool_size:
            raise ValueError("MONGODB_MIN_POOL_SIZE must not exceed MONGODB_MAX_POOL_SIZE")
        if self.email_backend == "smtp" and not self.smtp_host:
            raise ValueError("SMTP_HOST is required when EMAIL_BACKEND=smtp")
        razorpay = (self.razorpay_key_id, self.razorpay_key_secret, self.razorpay_webhook_secret)
        if any(razorpay) and not all(razorpay):
            raise ValueError("RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET must be set together")
        if self.is_production and self.razorpay_key_id.startswith("rzp_test_"):
            logger.warning("Razorpay test keys are configured in production; no real payments will be collected.")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
