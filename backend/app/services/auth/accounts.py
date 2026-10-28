"""Customer self-service account flows: sign-up, email verification, sign-in and password recovery."""

from datetime import timedelta

from beanie import UpdateResponse
from pymongo.errors import DuplicateKeyError

from app.core.clock import as_utc, utc_now
from app.core.config import settings
from app.core.exceptions import (
    AccountLockedError,
    AuthenticationError,
    ConflictError,
    InvalidRequestError,
    PermissionDeniedError,
)
from app.core.security import (
    generate_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    simulate_password_check,
    verify_password,
)
from app.models.auth import OtpPurpose, PasswordResetToken, RoleName, User, UserStatus
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PasswordResetCodeRequest,
    PasswordResetRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    VerifyEmailRequest,
)
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.auth.otp import consume_code, issue_code
from app.services.auth.sessions import IssuedTokens, create_session, revoke_user_sessions
from app.services.email import queue_email
from app.services.email_templates import (
    password_changed_email,
    password_reset_code_email,
    verification_code_email,
)

_CODE_EMAILS = {
    OtpPurpose.EMAIL_VERIFICATION: verification_code_email,
    OtpPurpose.PASSWORD_RESET: password_reset_code_email,
}
_INACTIVE_MESSAGES = {
    UserStatus.SUSPENDED: "Your account has been suspended. Please contact support.",
    UserStatus.INACTIVE: "Your account has been deactivated. Please contact support.",
}


def _invalid_credentials() -> AuthenticationError:
    return AuthenticationError("Incorrect email or password.", code="invalid_credentials")


def _invalid_code() -> InvalidRequestError:
    return InvalidRequestError("Incorrect or expired code.", code="invalid_otp")


async def find_user_by_email(email: str) -> User | None:
    return await User.find_one(User.email == email.lower())


async def _send_code(user: User, purpose: OtpPurpose) -> None:
    code = await issue_code(user, purpose)
    if code is not None:
        queue_email(_CODE_EMAILS[purpose](user.email, user.full_name, code))


def _can_receive_code(user: User, purpose: OtpPurpose) -> bool:
    if purpose == OtpPurpose.EMAIL_VERIFICATION:
        return not user.email_verified and user.status == UserStatus.PENDING_VERIFICATION
    return user.status in (UserStatus.ACTIVE, UserStatus.PENDING_VERIFICATION)


# --- Sign-up and verification -------------------------------------------------------------------


async def register(data: RegisterRequest, client: ClientInfo) -> User:
    if await find_user_by_email(data.email):
        raise ConflictError(
            "An account with this email already exists. Sign in or reset your password.", code="email_taken"
        )
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        full_name=data.full_name,
        role_name=RoleName.CUSTOMER,
        status=UserStatus.PENDING_VERIFICATION,
        password_changed_at=utc_now(),
    )
    try:
        await user.insert()
    except DuplicateKeyError as exc:
        raise ConflictError(
            "An account with this email already exists. Sign in or reset your password.", code="email_taken"
        ) from exc
    await _send_code(user, OtpPurpose.EMAIL_VERIFICATION)
    await record_audit("auth.register", actor_user_id=str(user.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address)
    return user


async def send_code(email: str, purpose: OtpPurpose) -> None:
    """Send a code if the account is eligible. Always silent so callers cannot probe for accounts."""
    user = await find_user_by_email(email)
    if user is not None and _can_receive_code(user, purpose):
        await _send_code(user, purpose)


async def verify_email(data: VerifyEmailRequest, client: ClientInfo) -> tuple[User, IssuedTokens]:
    user = await find_user_by_email(data.email)
    if user is None or not _can_receive_code(user, OtpPurpose.EMAIL_VERIFICATION):
        if user is not None and user.email_verified:
            raise InvalidRequestError("This email is already verified. Please sign in.", code="already_verified")
        raise _invalid_code()
    await consume_code(user, OtpPurpose.EMAIL_VERIFICATION, data.code)
    _mark_email_verified(user)
    user.last_login_at = utc_now()
    await user.save()
    tokens = await create_session(user, client)
    await record_audit("auth.email_verified", actor_user_id=str(user.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address)
    return user, tokens


def _mark_email_verified(user: User) -> None:
    now = utc_now()
    user.email_verified = True
    user.email_verified_at = user.email_verified_at or now
    if user.status == UserStatus.PENDING_VERIFICATION:
        user.status = UserStatus.ACTIVE
    user.touch()


# --- Sign-in ------------------------------------------------------------------------------------


async def login(data: LoginRequest, client: ClientInfo) -> tuple[User, IssuedTokens]:
    user = await find_user_by_email(data.email)
    if user is None:
        simulate_password_check(data.password)
        raise _invalid_credentials()
    if user.is_locked:
        minutes = max(1, int((as_utc(user.locked_until) - utc_now()).total_seconds() // 60) + 1)
        raise AccountLockedError(
            f"Too many failed sign-in attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''} "
            "or reset your password.",
            headers={"Retry-After": str(minutes * 60)},
        )
    if not verify_password(data.password, user.password_hash):
        await _register_failed_login(user, client)
        raise _invalid_credentials()

    # Status is revealed only after the password is proven, so it cannot be probed.
    if user.status in _INACTIVE_MESSAGES:
        raise PermissionDeniedError(_INACTIVE_MESSAGES[user.status], code="account_inactive")
    if not user.email_verified or user.status == UserStatus.PENDING_VERIFICATION:
        await _send_code(user, OtpPurpose.EMAIL_VERIFICATION)
        raise PermissionDeniedError(
            "Please verify your email address. We have sent you a verification code.", code="email_not_verified"
        )

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = utc_now()
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    await user.save()
    tokens = await create_session(user, client)
    await record_audit("auth.login", actor_user_id=str(user.id), target_type="session", target_id=tokens.session_id,
                       ip_address=client.ip_address)
    return user, tokens


async def _register_failed_login(user: User, client: ClientInfo) -> None:
    updated = await User.find_one(User.id == user.id).update(
        {"$inc": {"failed_login_attempts": 1}, "$set": {"updated_at": utc_now()}},
        response_type=UpdateResponse.NEW_DOCUMENT,
    )
    attempts = updated.failed_login_attempts if updated else user.failed_login_attempts + 1
    if attempts >= settings.login_max_failed_attempts:
        locked_until = utc_now() + timedelta(minutes=settings.login_lockout_minutes)
        await User.find_one(User.id == user.id).update(
            {"$set": {"locked_until": locked_until, "failed_login_attempts": 0}}
        )
        await record_audit("auth.account_locked", target_type="user", target_id=str(user.id),
                           ip_address=client.ip_address, failed_attempts=attempts)
    else:
        await record_audit("auth.login_failed", target_type="user", target_id=str(user.id),
                           ip_address=client.ip_address)


# --- Password recovery and change ---------------------------------------------------------------


async def create_password_reset_token(data: PasswordResetCodeRequest, client: ClientInfo) -> str:
    user = await find_user_by_email(data.email)
    if user is None or not _can_receive_code(user, OtpPurpose.PASSWORD_RESET):
        raise _invalid_code()
    await consume_code(user, OtpPurpose.PASSWORD_RESET, data.code)

    now = utc_now()
    await PasswordResetToken.find(
        PasswordResetToken.user_id == str(user.id), PasswordResetToken.used_at == None  # noqa: E711
    ).update({"$set": {"used_at": now}})
    token = generate_token()
    await PasswordResetToken(
        user_id=str(user.id),
        token_hash=hash_token(token),
        expires_at=now + timedelta(minutes=settings.password_reset_token_expire_minutes),
    ).insert()
    await record_audit("auth.password_reset_code_verified", target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address)
    return token


async def reset_password(data: PasswordResetRequest, client: ClientInfo) -> None:
    now = utc_now()
    reset = await PasswordResetToken.find_one(PasswordResetToken.token_hash == hash_token(data.reset_token))
    expired = InvalidRequestError(
        "This password reset link has expired. Please start again.", code="reset_token_invalid"
    )
    if reset is None or reset.used_at is not None or as_utc(reset.expires_at) <= now:
        raise expired
    claimed = await PasswordResetToken.find_one(
        PasswordResetToken.id == reset.id, PasswordResetToken.used_at == None  # noqa: E711
    ).update({"$set": {"used_at": now}})
    if claimed.modified_count == 0:
        raise expired

    user = await User.get(reset.user_id)
    if user is None or user.status in _INACTIVE_MESSAGES:
        raise expired
    _apply_new_password(user, data.new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    # Receiving the code proves ownership of the mailbox.
    _mark_email_verified(user)
    await user.save()
    await revoke_user_sessions(str(user.id), reason="password_reset")
    queue_email(password_changed_email(user.email, user.full_name))
    await record_audit("auth.password_reset", actor_user_id=str(user.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address)


async def change_password(user: User, data: ChangePasswordRequest, session_id: str, client: ClientInfo) -> User:
    if not verify_password(data.current_password, user.password_hash):
        raise InvalidRequestError("Your current password is incorrect.", code="invalid_current_password")
    _apply_new_password(user, data.new_password)
    await user.save()
    await revoke_user_sessions(str(user.id), reason="password_changed", except_session_id=session_id)
    queue_email(password_changed_email(user.email, user.full_name))
    await record_audit("auth.password_changed", actor_user_id=str(user.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address)
    return user


def _apply_new_password(user: User, new_password: str) -> None:
    user.password_hash = hash_password(new_password)
    user.password_changed_at = utc_now()
    user.must_change_password = False
    user.touch()


# --- Profile ------------------------------------------------------------------------------------


async def update_profile(user: User, data: ProfileUpdateRequest) -> User:
    if data.full_name is not None:
        user.full_name = data.full_name
    if data.language is not None:
        user.language = data.language
    user.touch()
    await user.save()
    return user
