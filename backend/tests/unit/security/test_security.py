import jwt
import pytest

from app.core import security


def test_password_hash_and_verify():
    hashed = security.hash_password("Strong-password-123!")
    assert hashed != "Strong-password-123!"
    assert security.verify_password("Strong-password-123!", hashed)
    assert not security.verify_password("wrong-password", hashed)


def test_access_token_contains_required_claims(monkeypatch):
    monkeypatch.setattr(security.settings, "jwt_secret", "x" * 64)
    token = security.create_access_token("user-1", "CUSTOMER", "session-1")
    payload = security.decode_token(token, "access")
    assert payload["sub"] == "user-1"
    assert payload["role"] == "CUSTOMER"
    assert payload["sid"] == "session-1"
    assert payload["type"] == "access"
    for claim in ("iat", "exp", "jti"):
        assert claim in payload


def test_token_type_is_enforced(monkeypatch):
    monkeypatch.setattr(security.settings, "jwt_secret", "x" * 64)
    token, _ = security.create_refresh_token("user-1", "session-1")
    with pytest.raises(jwt.InvalidTokenError):
        security.decode_token(token, "access")
