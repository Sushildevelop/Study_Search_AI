"""Application errors carrying a stable machine-readable ``code`` next to the human ``detail``.

Clients branch on ``code`` (for example ``email_not_verified``) and show ``detail`` to people.
"""

from fastapi import Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(
        self,
        detail: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        self.code = code or self.code
        self.status_code = status_code or self.status_code
        self.headers = headers


class InvalidRequestError(AppError):
    status_code = 400
    code = "invalid_request"


class AuthenticationError(AppError):
    status_code = 401
    code = "authentication_failed"


class PermissionDeniedError(AppError):
    status_code = 403
    code = "permission_denied"


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class AccountLockedError(AppError):
    status_code = 423
    code = "account_locked"


class TooManyRequestsError(AppError):
    status_code = 429
    code = "too_many_requests"


class PaymentProviderError(AppError):
    """The payment provider rejected a request or could not be reached."""

    status_code = 502
    code = "payment_provider_error"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "service_unavailable"


async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
        headers=exc.headers,
    )
