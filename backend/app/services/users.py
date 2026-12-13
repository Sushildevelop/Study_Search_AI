"""Administrative user management: staff provisioning, role/status changes and listing."""

import re

from beanie import PydanticObjectId
from beanie.operators import In
from pymongo.errors import DuplicateKeyError

from app.core.clock import utc_now
from app.core.exceptions import ConflictError, InvalidRequestError, NotFoundError
from app.core.security import generate_temporary_password, hash_password
from app.models.auth import RoleName, User, UserStatus
from app.schemas.user_management import StaffCreateRequest, UserAdminUpdate
from app.services.audit import record_audit
from app.services.auth.context import ClientInfo
from app.services.auth.sessions import revoke_user_sessions
from app.services.email import queue_email
from app.services.email_templates import staff_invitation_email


def _email_taken() -> ConflictError:
    return ConflictError("An account with this email already exists.", code="email_taken")


async def _insert_unique(user: User) -> None:
    if await User.find_one(User.email == user.email):
        raise _email_taken()
    try:
        await user.insert()
    except DuplicateKeyError as exc:
        raise _email_taken() from exc


async def create_staff(data: StaffCreateRequest, admin: User, client: ClientInfo) -> tuple[User, str | None]:
    """Create a staff/admin account. Returns the user and the generated password, if one was generated."""
    generated_password = None if data.password else generate_temporary_password()
    now = utc_now()
    user = User(
        email=data.email,
        password_hash=hash_password(data.password or generated_password),
        full_name=data.full_name,
        role_name=data.role,
        status=UserStatus.ACTIVE,
        # Provisioned by an administrator for a known person; the first sign-in forces a private password.
        email_verified=True,
        email_verified_at=now,
        must_change_password=True,
        password_changed_at=now,
        language=data.language,
        created_by=str(admin.id),
    )
    await _insert_unique(user)
    queue_email(staff_invitation_email(user.email, user.full_name, user.role_name.value, generated_password))
    await record_audit("admin.staff_created", actor_user_id=str(admin.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address, role=user.role_name.value)
    return user, generated_password


async def create_initial_admin(email: str, full_name: str, password: str) -> User:
    """Bootstrap an administrator from the command line."""
    now = utc_now()
    user = User(
        email=email.strip().lower(),
        password_hash=hash_password(password),
        full_name=" ".join(full_name.split()),
        role_name=RoleName.ADMIN,
        status=UserStatus.ACTIVE,
        email_verified=True,
        email_verified_at=now,
        password_changed_at=now,
    )
    await _insert_unique(user)
    await record_audit("admin.bootstrap_admin_created", target_type="user", target_id=str(user.id))
    return user


async def update_user(user_id: str, data: UserAdminUpdate, admin: User, client: ClientInfo) -> User:
    user = await User.get(user_id) if _is_object_id(user_id) else None
    if user is None:
        raise NotFoundError("User not found.")
    is_self = user.id == admin.id
    if is_self and data.role is not None and data.role != user.role_name:
        raise InvalidRequestError("You cannot change your own role.", code="self_modification")
    if is_self and data.status is not None and data.status != UserStatus.ACTIVE:
        raise InvalidRequestError("You cannot deactivate your own account.", code="self_modification")

    changes: dict[str, object] = {}
    revoke_reason: str | None = None
    if data.role is not None and data.role != user.role_name:
        changes["role"] = {"from": user.role_name.value, "to": data.role.value}
        user.role_name = data.role
        revoke_reason = "role_changed"
    if data.status is not None and data.status != user.status:
        changes["status"] = {"from": user.status.value, "to": data.status.value}
        user.status = data.status
        if data.status != UserStatus.ACTIVE:
            revoke_reason = f"status_{data.status.value}"
    if data.full_name is not None and data.full_name != user.full_name:
        changes["full_name"] = True
        user.full_name = data.full_name
    if data.language is not None and data.language != user.language:
        changes["language"] = data.language
        user.language = data.language
    if not changes:
        return user

    user.touch()
    await user.save()
    if revoke_reason:
        await revoke_user_sessions(str(user.id), reason=revoke_reason)
    await record_audit("admin.user_updated", actor_user_id=str(admin.id), target_type="user", target_id=str(user.id),
                       ip_address=client.ip_address, changes=changes)
    return user


async def revoke_all_sessions(user_id: str, admin: User, client: ClientInfo) -> None:
    user = await User.get(user_id) if _is_object_id(user_id) else None
    if user is None:
        raise NotFoundError("User not found.")
    await revoke_user_sessions(str(user.id), reason="admin_revoked")
    await record_audit("admin.sessions_revoked", actor_user_id=str(admin.id), target_type="user",
                       target_id=str(user.id), ip_address=client.ip_address)


async def list_users(
    *, page: int, page_size: int, role: RoleName | None, status: UserStatus | None, search: str | None
) -> tuple[list[User], int]:
    query: dict[str, object] = {}
    if role:
        query["role_name"] = role.value
    if status:
        query["status"] = status.value
    if search and search.strip():
        pattern = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [{"email": pattern}, {"full_name": pattern}]
    finder = User.find(query)
    total = await finder.count()
    users = await finder.sort(-User.created_at).skip((page - 1) * page_size).limit(page_size).to_list()
    return users, total


def _is_object_id(value: str) -> bool:
    return bool(re.fullmatch(r"[0-9a-fA-F]{24}", value))


async def users_by_id(user_ids: set[str]) -> dict[str, User]:
    """Batch lookup for joining user names and emails onto rows; unknown or malformed ids are skipped."""
    object_ids = [PydanticObjectId(value) for value in user_ids if value and PydanticObjectId.is_valid(value)]
    if not object_ids:
        return {}
    users = await User.find(In(User.id, object_ids)).to_list()
    return {str(user.id): user for user in users}
