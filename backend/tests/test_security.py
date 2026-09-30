from app.core.security import create_access_token, decode_token, hash_password, verify_password
from app.models.auth import RoleName


def test_password_hashing() -> None:
    password = "StrongPassword123!"
    hashed = hash_password(password)
    assert hashed != password
    assert verify_password(password, hashed)
    assert not verify_password("wrong-password", hashed)


def test_access_token_contains_role_and_session() -> None:
    token = create_access_token("user-123", RoleName.CUSTOMER.value, "session-123")
    payload = decode_token(token, "access")
    assert payload["sub"] == "user-123"
    assert payload["role"] == "CUSTOMER"
    assert payload["sid"] == "session-123"
    assert payload["type"] == "access"


def test_invalid_token_type_rejected() -> None:
    token = create_access_token("user-123", RoleName.CUSTOMER.value, "session-123")
    try:
        decode_token(token, "refresh")
    except Exception:
        pass
    else:
        raise AssertionError("Expected invalid token type")
