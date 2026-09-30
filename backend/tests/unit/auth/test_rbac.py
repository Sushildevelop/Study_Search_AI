import pytest
from fastapi import HTTPException
from types import SimpleNamespace

from app.core.permissions import require_permission
from app.models.auth import RoleName

@pytest.mark.asyncio
async def test_customer_cannot_use_admin_permission():
    dependency = require_permission("users:manage")
    user = SimpleNamespace(role_name=RoleName.CUSTOMER)
    with pytest.raises(HTTPException) as exc:
        await dependency(user)
    assert exc.value.status_code == 403

@pytest.mark.asyncio
async def test_staff_can_read_users_but_cannot_manage_users():
    user = SimpleNamespace(role_name=RoleName.STAFF)
    await require_permission("users:read")(user)
    with pytest.raises(HTTPException) as exc:
        await require_permission("users:manage")(user)
    assert exc.value.status_code == 403

@pytest.mark.asyncio
async def test_admin_has_management_permissions():
    user = SimpleNamespace(role_name=RoleName.ADMIN)
    await require_permission("users:manage")(user)
    await require_permission("system:manage")(user)
