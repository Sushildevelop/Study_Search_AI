"""Thin async client for the Razorpay REST API plus signature verification.

The official SDK is synchronous (``requests``) and would block the event loop, so the few endpoints billing
needs are called directly with ``httpx``. Every failure surfaces as :class:`RazorpayError`.
"""

import asyncio
from datetime import datetime
import hashlib
import hmac
import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_RETRYABLE_STATUS = {429, 500, 502, 503, 504}


class RazorpayError(Exception):
    def __init__(self, message: str, *, status_code: int | None = None, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def _hmac_sha256(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_webhook_signature(body: bytes, signature: str | None, secret: str) -> bool:
    """``X-Razorpay-Signature`` is the hex HMAC-SHA256 of the raw request body keyed by the webhook secret."""
    if not signature or not secret:
        return False
    return hmac.compare_digest(_hmac_sha256(secret, body), signature.strip())


def verify_subscription_signature(payment_id: str, subscription_id: str, signature: str, secret: str) -> bool:
    """Checkout returns ``HMAC-SHA256(payment_id + "|" + subscription_id)`` keyed by the API key secret."""
    if not signature or not secret:
        return False
    expected = _hmac_sha256(secret, f"{payment_id}|{subscription_id}".encode("utf-8"))
    return hmac.compare_digest(expected, signature.strip())


class RazorpayClient:
    def __init__(
        self,
        key_id: str,
        key_secret: str,
        *,
        base_url: str = "https://api.razorpay.com/v1",
        timeout: float = 15.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.key_id = key_id
        self._http = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            auth=(key_id, key_secret),
            timeout=timeout,
            transport=transport,
            headers={"Content-Type": "application/json"},
        )

    async def close(self) -> None:
        await self._http.aclose()

    async def _request(self, method: str, path: str, *, json: dict | None = None, retries: int = 0) -> dict[str, Any]:
        """Retries only requests that are safe to repeat (reads); creates and cancels run exactly once."""
        attempt = 0
        while True:
            try:
                response = await self._http.request(method, path, json=json)
            except httpx.HTTPError as exc:
                if attempt < retries:
                    attempt += 1
                    await asyncio.sleep(0.5 * attempt)
                    continue
                logger.warning("Razorpay %s %s failed: %s", method, path, exc)
                raise RazorpayError("Could not reach Razorpay.") from exc
            if response.status_code in _RETRYABLE_STATUS and attempt < retries:
                attempt += 1
                await asyncio.sleep(0.5 * attempt)
                continue
            if response.is_success:
                return response.json()
            error = {}
            try:
                error = response.json().get("error") or {}
            except ValueError:
                pass
            message = error.get("description") or f"Razorpay returned HTTP {response.status_code}."
            logger.warning("Razorpay %s %s -> %s %s", method, path, response.status_code, message)
            raise RazorpayError(message, status_code=response.status_code, code=error.get("code"))

    async def create_plan(self, *, name: str, amount_paise: int, currency: str, description: str) -> dict[str, Any]:
        return await self._request("POST", "/plans", json={
            "period": "monthly",
            "interval": 1,
            "item": {"name": name, "amount": amount_paise, "currency": currency, "description": description},
        })

    async def create_subscription(
        self,
        *,
        plan_id: str,
        total_count: int,
        expire_by: datetime,
        start_at: datetime | None = None,
        notes: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {
            "plan_id": plan_id,
            "total_count": total_count,
            "quantity": 1,
            "customer_notify": 1,
            "expire_by": int(expire_by.timestamp()),
            "notes": notes or {},
        }
        if start_at is not None:
            body["start_at"] = int(start_at.timestamp())
        return await self._request("POST", "/subscriptions", json=body)

    async def fetch_subscription(self, subscription_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/subscriptions/{subscription_id}", retries=2)

    async def cancel_subscription(self, subscription_id: str, *, at_cycle_end: bool) -> dict[str, Any]:
        return await self._request(
            "POST", f"/subscriptions/{subscription_id}/cancel", json={"cancel_at_cycle_end": 1 if at_cycle_end else 0}
        )

    async def fetch_payment(self, payment_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/payments/{payment_id}", retries=2)

    async def fetch_invoice(self, invoice_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/invoices/{invoice_id}", retries=2)


_client: RazorpayClient | None = None


def get_razorpay_client() -> RazorpayClient:
    global _client
    if _client is None:
        _client = RazorpayClient(
            settings.razorpay_key_id,
            settings.razorpay_key_secret,
            base_url=settings.razorpay_api_base_url,
            timeout=settings.razorpay_timeout_seconds,
        )
    return _client


def set_razorpay_client(client: RazorpayClient | None) -> None:
    """Swap the shared client (tests use a fake)."""
    global _client
    _client = client


async def close_razorpay_client() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
