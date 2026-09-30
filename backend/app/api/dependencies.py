from typing import Annotated
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.core.security import decode_token
from app.models.auth import RoleName, User, UserSession

bearer = HTTPBearer(auto_error=False)

async def current_user(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    try:
        payload = decode_token(credentials.credentials, "access")
        user_id = payload["sub"]
        session_id = payload["sid"]
    except (jwt.PyJWTError, KeyError) as exc:
        raise HTTPException(status_code=401, detail="Invalid access token") from exc
    user = await User.get(user_id)
    session = await UserSession.find_one(UserSession.session_id == session_id, UserSession.user_id == user_id)
    if not user or user.status.value != "active" or not session or session.revoked_at or session.expires_at <= __import__("datetime").datetime.now(__import__("datetime").timezone.utc):
        raise HTTPException(status_code=401, detail="User session is unavailable")
    return user

def require_roles(*roles: RoleName):
    async def dependency(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role_name not in roles:
            raise HTTPException(status_code=403, detail="Insufficient role")
        return user
    return dependency
