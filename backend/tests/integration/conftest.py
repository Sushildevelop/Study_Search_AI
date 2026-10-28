import re

import httpx
import pytest
from beanie import init_beanie
from mongomock_motor import AsyncMongoMockClient

from app.core.config import settings
from app.core.database import DOCUMENT_MODELS
from app.main import create_app
from app.services import email as email_service
from app.services.email import EmailMessage, flush_emails
from app.services.users import create_initial_admin

PASSWORD = "Learning-2026"


class MemoryEmailBackend:
    def __init__(self) -> None:
        self.outbox: list[EmailMessage] = []

    async def send(self, message: EmailMessage) -> None:
        self.outbox.append(message)


class Mailbox:
    def __init__(self, backend: MemoryEmailBackend) -> None:
        self._backend = backend

    async def messages(self, to: str | None = None) -> list[EmailMessage]:
        await flush_emails()
        return [m for m in self._backend.outbox if to is None or m.to == to]

    async def latest_code(self, to: str) -> str:
        messages = await self.messages(to)
        assert messages, f"no email sent to {to}"
        match = re.search(r"\b(\d{%d})\b" % settings.otp_length, messages[-1].text)
        assert match, "email does not contain a code"
        return match.group(1)


@pytest.fixture
async def mailbox(monkeypatch):
    backend = MemoryEmailBackend()
    monkeypatch.setattr(email_service, "_backend", backend)
    return Mailbox(backend)


@pytest.fixture(autouse=True)
def fast_otp(monkeypatch):
    # Let tests request consecutive codes without waiting out the resend cooldown.
    monkeypatch.setattr(settings, "otp_resend_cooldown_seconds", 0)


@pytest.fixture
async def client(monkeypatch, mailbox):
    await init_beanie(database=AsyncMongoMockClient()["studysearch_test"], document_models=DOCUMENT_MODELS)

    async def no_rate_limit(*args, **kwargs):
        return None

    monkeypatch.setattr("app.main.enforce_rate_limit", no_rate_limit)
    monkeypatch.setattr("app.api.routes.auth.enforce_rate_limit", no_rate_limit)
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        yield http


async def register_and_verify(client: httpx.AsyncClient, mailbox: Mailbox, email: str, password: str = PASSWORD) -> dict:
    response = await client.post("/api/v1/auth/register", json={"email": email, "password": password, "full_name": "Test Learner"})
    assert response.status_code == 201, response.text
    code = await mailbox.latest_code(email)
    response = await client.post("/api/v1/auth/email/verify", json={"email": email, "code": code})
    assert response.status_code == 200, response.text
    return response.json()


async def login(client: httpx.AsyncClient, email: str, password: str = PASSWORD) -> dict:
    response = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()


async def admin_token(client: httpx.AsyncClient) -> str:
    await create_initial_admin("admin@example.com", "Site Admin", PASSWORD)
    return (await login(client, "admin@example.com"))["access_token"]


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
