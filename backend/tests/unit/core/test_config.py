import pytest
from pydantic import ValidationError

from app.core.config import Settings

SECRET = "x" * 64


def make(**overrides) -> Settings:
    return Settings(_env_file=None, jwt_secret=SECRET, **overrides)


def test_unknown_app_env_is_rejected_instead_of_treated_as_development():
    with pytest.raises(ValidationError):
        make(app_env="prod")
    assert make(app_env="production").is_production


def test_cors_origins_are_parsed_and_wildcard_is_rejected():
    assert make(cors_origins=" https://a.example , https://b.example ,").cors_origin_list == [
        "https://a.example",
        "https://b.example",
    ]
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        make(cors_origins="*")


def test_pool_and_rag_bounds_are_validated():
    with pytest.raises(ValidationError, match="MONGODB_MIN_POOL_SIZE"):
        make(mongodb_min_pool_size=50, mongodb_max_pool_size=20)
    with pytest.raises(ValidationError):
        make(rag_score_threshold=1.5)


def test_production_requires_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None, app_env="production", jwt_secret="")
