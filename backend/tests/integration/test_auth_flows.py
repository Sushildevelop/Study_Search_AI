from datetime import timedelta

import pytest

from app.core.config import settings
from app.services.auth import sessions
from tests.integration.conftest import PASSWORD, admin_token, bearer, login, register_and_verify

pytestmark = pytest.mark.integration

COOKIE = settings.auth_cookie_name


# --- Registration and email verification --------------------------------------------------------


async def test_register_requires_email_verification_before_sign_in(client, mailbox):
    response = await client.post(
        "/api/v1/auth/register", json={"email": "Learner@Example.com", "password": PASSWORD, "full_name": "  Asha   Rao "}
    )
    assert response.status_code == 201
    assert response.json()["email"] == "learner@example.com"

    response = await client.post("/api/v1/auth/login", json={"email": "learner@example.com", "password": PASSWORD})
    assert response.status_code == 403
    assert response.json()["code"] == "email_not_verified"

    code = await mailbox.latest_code("learner@example.com")
    response = await client.post("/api/v1/auth/email/verify", json={"email": "learner@example.com", "code": code})
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email_verified"] is True
    assert body["user"]["status"] == "active"
    assert body["user"]["full_name"] == "Asha Rao"
    assert COOKIE in response.cookies

    me = await client.get("/api/v1/auth/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["role"] == "CUSTOMER"


async def test_register_rejects_duplicate_email(client, mailbox):
    await register_and_verify(client, mailbox, "dup@example.com")
    response = await client.post("/api/v1/auth/register", json={"email": "DUP@example.com", "password": PASSWORD, "full_name": "Other"})
    assert response.status_code == 409
    assert response.json()["code"] == "email_taken"


@pytest.mark.parametrize("password", ["short1", "onlyletters", "12345678901", " Padded-123 "])
async def test_register_enforces_password_policy(client, password):
    response = await client.post("/api/v1/auth/register", json={"email": "weak@example.com", "password": password, "full_name": "Weak"})
    assert response.status_code == 422


async def test_register_cannot_choose_role(client, mailbox):
    body = await register_and_verify(client, mailbox, "sneaky@example.com")
    assert body["user"]["role"] == "CUSTOMER"
    response = await client.post(
        "/api/v1/auth/register", json={"email": "sneaky2@example.com", "password": PASSWORD, "full_name": "Sneaky", "role": "ADMIN"}
    )
    assert response.status_code == 201
    code = await mailbox.latest_code("sneaky2@example.com")
    verified = await client.post("/api/v1/auth/email/verify", json={"email": "sneaky2@example.com", "code": code})
    assert verified.json()["user"]["role"] == "CUSTOMER"


async def test_wrong_codes_are_limited(client, mailbox):
    await client.post("/api/v1/auth/register", json={"email": "otp@example.com", "password": PASSWORD, "full_name": "Otp User"})
    code = await mailbox.latest_code("otp@example.com")
    wrong = "000000" if code != "000000" else "111111"

    for remaining in range(settings.otp_max_attempts - 1, 0, -1):
        response = await client.post("/api/v1/auth/email/verify", json={"email": "otp@example.com", "code": wrong})
        assert response.status_code == 400
        assert response.json()["code"] == "invalid_otp"
        assert str(remaining) in response.json()["detail"]

    response = await client.post("/api/v1/auth/email/verify", json={"email": "otp@example.com", "code": wrong})
    assert response.json()["code"] == "otp_attempts_exceeded"
    # Even the right code is refused once the attempts are spent.
    response = await client.post("/api/v1/auth/email/verify", json={"email": "otp@example.com", "code": code})
    assert response.json()["code"] == "otp_attempts_exceeded"


async def test_resending_a_code_invalidates_the_previous_one(client, mailbox):
    await client.post("/api/v1/auth/register", json={"email": "resend@example.com", "password": PASSWORD, "full_name": "Resend"})
    first = await mailbox.latest_code("resend@example.com")
    response = await client.post("/api/v1/auth/otp/send", json={"email": "resend@example.com", "purpose": "email_verification"})
    assert response.status_code == 202
    second = await mailbox.latest_code("resend@example.com")
    assert len(await mailbox.messages("resend@example.com")) == 2

    if first != second:
        stale = await client.post("/api/v1/auth/email/verify", json={"email": "resend@example.com", "code": first})
        assert stale.status_code == 400
    response = await client.post("/api/v1/auth/email/verify", json={"email": "resend@example.com", "code": second})
    assert response.status_code == 200


async def test_resend_cooldown_is_silent(client, mailbox, monkeypatch):
    monkeypatch.setattr(settings, "otp_resend_cooldown_seconds", 60)
    await client.post("/api/v1/auth/register", json={"email": "cool@example.com", "password": PASSWORD, "full_name": "Cool"})
    response = await client.post("/api/v1/auth/otp/send", json={"email": "cool@example.com", "purpose": "email_verification"})
    assert response.status_code == 202
    assert len(await mailbox.messages("cool@example.com")) == 1


async def test_send_code_does_not_reveal_unknown_accounts(client, mailbox):
    response = await client.post("/api/v1/auth/otp/send", json={"email": "ghost@example.com", "purpose": "password_reset"})
    assert response.status_code == 202
    assert await mailbox.messages() == []


# --- Sign-in and sessions -----------------------------------------------------------------------


async def test_login_errors_do_not_reveal_whether_the_account_exists(client, mailbox):
    await register_and_verify(client, mailbox, "known@example.com")
    unknown = await client.post("/api/v1/auth/login", json={"email": "unknown@example.com", "password": PASSWORD})
    wrong = await client.post("/api/v1/auth/login", json={"email": "known@example.com", "password": "Wrong-pass-1"})
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()


async def test_repeated_failures_lock_the_account(client, mailbox):
    await register_and_verify(client, mailbox, "locked@example.com")
    for _ in range(settings.login_max_failed_attempts):
        response = await client.post("/api/v1/auth/login", json={"email": "locked@example.com", "password": "Wrong-pass-1"})
        assert response.status_code == 401
    response = await client.post("/api/v1/auth/login", json={"email": "locked@example.com", "password": PASSWORD})
    assert response.status_code == 423
    assert response.json()["code"] == "account_locked"
    assert "Retry-After" in response.headers


async def test_refresh_rotates_tokens_and_detects_reuse(client, mailbox, monkeypatch):
    await register_and_verify(client, mailbox, "rotate@example.com")
    original = client.cookies.get(COOKIE)

    first = await client.post("/api/v1/auth/refresh")
    assert first.status_code == 200
    rotated = first.cookies.get(COOKIE)
    assert rotated and rotated != original
    access = first.json()["access_token"]
    assert (await client.get("/api/v1/auth/me", headers=bearer(access))).status_code == 200

    client.cookies.clear()
    # A second tab presenting the just-rotated token is tolerated without revoking the session...
    conflict = await client.post("/api/v1/auth/refresh", cookies={COOKIE: original})
    assert conflict.json()["code"] == "refresh_conflict"
    assert (await client.get("/api/v1/auth/me", headers=bearer(access))).status_code == 200

    # ...but replaying it later means it leaked: the whole session dies.
    monkeypatch.setattr(sessions, "REFRESH_REUSE_GRACE", timedelta(0))
    client.cookies.clear()
    reused = await client.post("/api/v1/auth/refresh", cookies={COOKIE: original})
    assert reused.status_code == 401
    assert reused.json()["code"] == "session_expired"
    assert (await client.get("/api/v1/auth/me", headers=bearer(access))).status_code == 401
    client.cookies.clear()
    assert (await client.post("/api/v1/auth/refresh", cookies={COOKIE: rotated})).status_code == 401


async def test_logout_revokes_the_session(client, mailbox):
    body = await register_and_verify(client, mailbox, "bye@example.com")
    response = await client.post("/api/v1/auth/logout")
    assert response.status_code == 204
    assert (await client.get("/api/v1/auth/me", headers=bearer(body["access_token"]))).status_code == 401
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401


async def test_sessions_can_be_listed_and_revoked(client, mailbox):
    await register_and_verify(client, mailbox, "devices@example.com")
    client.cookies.clear()
    second = await login(client, "devices@example.com")
    headers = bearer(second["access_token"])

    listed = (await client.get("/api/v1/auth/sessions", headers=headers)).json()
    assert len(listed) == 2
    other = next(item for item in listed if not item["current"])
    assert (await client.delete(f"/api/v1/auth/sessions/{other['id']}", headers=headers)).status_code == 204
    assert len((await client.get("/api/v1/auth/sessions", headers=headers)).json()) == 1

    assert (await client.post("/api/v1/auth/logout-all", headers=headers)).status_code == 204
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 401


async def test_missing_or_invalid_token_is_rejected(client):
    assert (await client.get("/api/v1/auth/me")).json()["code"] == "not_authenticated"
    assert (await client.get("/api/v1/auth/me", headers=bearer("not-a-jwt"))).json()["code"] == "token_invalid"


# --- Password recovery and change ---------------------------------------------------------------


async def test_forgot_password_flow(client, mailbox):
    old = await register_and_verify(client, mailbox, "forgot@example.com")
    client.cookies.clear()

    assert (await client.post("/api/v1/auth/password/forgot", json={"email": "forgot@example.com"})).status_code == 202
    code = await mailbox.latest_code("forgot@example.com")
    verified = await client.post("/api/v1/auth/password/verify-code", json={"email": "forgot@example.com", "code": code})
    assert verified.status_code == 200
    reset_token = verified.json()["reset_token"]

    reset = await client.post("/api/v1/auth/password/reset", json={"reset_token": reset_token, "new_password": "Brand-new-2026"})
    assert reset.status_code == 200
    replay = await client.post("/api/v1/auth/password/reset", json={"reset_token": reset_token, "new_password": "Another-2026"})
    assert replay.json()["code"] == "reset_token_invalid"

    assert (await client.get("/api/v1/auth/me", headers=bearer(old["access_token"]))).status_code == 401
    assert (await client.post("/api/v1/auth/login", json={"email": "forgot@example.com", "password": PASSWORD})).status_code == 401
    await login(client, "forgot@example.com", "Brand-new-2026")
    notices = await mailbox.messages("forgot@example.com")
    assert "password was changed" in notices[-1].subject


async def test_password_reset_also_verifies_a_pending_email(client, mailbox):
    await client.post("/api/v1/auth/register", json={"email": "pending@example.com", "password": PASSWORD, "full_name": "Pending"})
    await client.post("/api/v1/auth/password/forgot", json={"email": "pending@example.com"})
    code = await mailbox.latest_code("pending@example.com")
    token = (await client.post("/api/v1/auth/password/verify-code", json={"email": "pending@example.com", "code": code})).json()["reset_token"]
    await client.post("/api/v1/auth/password/reset", json={"reset_token": token, "new_password": "Brand-new-2026"})
    body = await login(client, "pending@example.com", "Brand-new-2026")
    assert body["user"]["email_verified"] is True


async def test_change_password_keeps_current_session_only(client, mailbox):
    first = await register_and_verify(client, mailbox, "change@example.com")
    client.cookies.clear()
    second = await login(client, "change@example.com")

    wrong = await client.post(
        "/api/v1/auth/password/change",
        json={"current_password": "Wrong-pass-1", "new_password": "Brand-new-2026"},
        headers=bearer(second["access_token"]),
    )
    assert wrong.json()["code"] == "invalid_current_password"

    response = await client.post(
        "/api/v1/auth/password/change",
        json={"current_password": PASSWORD, "new_password": "Brand-new-2026"},
        headers=bearer(second["access_token"]),
    )
    assert response.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=bearer(second["access_token"]))).status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=bearer(first["access_token"]))).status_code == 401


# --- Staff provisioning -------------------------------------------------------------------------


async def test_admin_creates_staff_who_must_change_password(client, mailbox):
    token = await admin_token(client)
    created = await client.post(
        "/api/v1/admin/staff", json={"email": "staff@example.com", "full_name": "Ravi Staff"}, headers=bearer(token)
    )
    assert created.status_code == 201
    body = created.json()
    assert body["user"]["role"] == "STAFF"
    assert body["user"]["must_change_password"] is True
    temporary = body["temporary_password"]
    invitation = (await mailbox.messages("staff@example.com"))[-1]
    assert temporary in invitation.text

    client.cookies.clear()
    staff = await login(client, "staff@example.com", temporary)
    headers = bearer(staff["access_token"])
    blocked = await client.get("/api/v1/staff/access-check", headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "password_change_required"
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200

    changed = await client.post(
        "/api/v1/auth/password/change", json={"current_password": temporary, "new_password": "Staff-pass-2026"}, headers=headers
    )
    assert changed.json()["user"]["must_change_password"] is False
    assert (await client.get("/api/v1/staff/access-check", headers=headers)).status_code == 200


async def test_admin_can_set_the_initial_staff_password(client, mailbox):
    token = await admin_token(client)
    created = await client.post(
        "/api/v1/admin/staff",
        json={"email": "lead@example.com", "full_name": "Team Lead", "role": "ADMIN", "password": "Chosen-pass-2026"},
        headers=bearer(token),
    )
    assert created.status_code == 201
    assert created.json()["temporary_password"] is None
    assert "Chosen-pass-2026" not in (await mailbox.messages("lead@example.com"))[-1].text


async def test_staff_creation_is_admin_only(client, mailbox):
    customer = await register_and_verify(client, mailbox, "customer@example.com")
    response = await client.post(
        "/api/v1/admin/staff", json={"email": "x@example.com", "full_name": "Nope"}, headers=bearer(customer["access_token"])
    )
    assert response.status_code == 403

    token = await admin_token(client)
    duplicate = await client.post(
        "/api/v1/admin/staff", json={"email": "customer@example.com", "full_name": "Dup"}, headers=bearer(token)
    )
    assert duplicate.status_code == 409


async def test_suspending_a_user_revokes_access(client, mailbox):
    customer = await register_and_verify(client, mailbox, "suspend@example.com")
    client.cookies.clear()
    token = await admin_token(client)
    user_id = customer["user"]["id"]

    response = await client.patch(f"/api/v1/admin/users/{user_id}", json={"status": "suspended"}, headers=bearer(token))
    assert response.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=bearer(customer["access_token"]))).status_code == 401
    blocked = await client.post("/api/v1/auth/login", json={"email": "suspend@example.com", "password": PASSWORD})
    assert blocked.json()["code"] == "account_inactive"


async def test_admin_cannot_demote_or_suspend_self(client):
    token = await admin_token(client)
    me = (await client.get("/api/v1/auth/me", headers=bearer(token))).json()
    demote = await client.patch(f"/api/v1/admin/users/{me['id']}", json={"role": "CUSTOMER"}, headers=bearer(token))
    assert demote.json()["code"] == "self_modification"
    suspend = await client.patch(f"/api/v1/admin/users/{me['id']}", json={"status": "suspended"}, headers=bearer(token))
    assert suspend.json()["code"] == "self_modification"


async def test_admin_user_search(client, mailbox):
    await register_and_verify(client, mailbox, "findme@example.com")
    client.cookies.clear()
    token = await admin_token(client)
    response = await client.get("/api/v1/admin/users", params={"q": "FINDME"}, headers=bearer(token))
    assert [item["email"] for item in response.json()["items"]] == ["findme@example.com"]
    response = await client.get("/api/v1/admin/users", params={"q": ".*"}, headers=bearer(token))
    assert response.json()["total"] == 0
