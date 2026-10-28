"""Outgoing email with pluggable backends.

``console`` logs messages (local development), ``smtp`` delivers them. Delivery runs in a background
task so request latency never depends on the mail server and never reveals whether an account exists.
"""

import asyncio
from dataclasses import dataclass
from email.message import EmailMessage as MimeMessage
from email.utils import formataddr, parseaddr
import logging
import smtplib
import ssl
from typing import Protocol

from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class EmailMessage:
    to: str
    subject: str
    text: str
    html: str | None = None


class EmailBackend(Protocol):
    async def send(self, message: EmailMessage) -> None: ...


class ConsoleEmailBackend:
    async def send(self, message: EmailMessage) -> None:
        logger.info("Email (console backend)\nTo: %s\nSubject: %s\n\n%s", message.to, message.subject, message.text)


class SmtpEmailBackend:
    async def send(self, message: EmailMessage) -> None:
        await asyncio.to_thread(self._send_sync, message)

    @staticmethod
    def _send_sync(message: EmailMessage) -> None:
        mime = MimeMessage()
        name, address = parseaddr(settings.email_from)
        mime["From"] = formataddr((name, address))
        mime["To"] = message.to
        mime["Subject"] = message.subject
        mime.set_content(message.text)
        if message.html:
            mime.add_alternative(message.html, subtype="html")

        context = ssl.create_default_context()
        timeout = settings.smtp_timeout_seconds
        if settings.smtp_use_ssl:
            client: smtplib.SMTP = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=timeout, context=context)
        else:
            client = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=timeout)
        with client:
            if not settings.smtp_use_ssl and settings.smtp_use_starttls:
                client.starttls(context=context)
            if settings.smtp_username:
                client.login(settings.smtp_username, settings.smtp_password)
            client.send_message(mime)


def _default_backend() -> EmailBackend:
    return SmtpEmailBackend() if settings.email_backend == "smtp" else ConsoleEmailBackend()


_backend: EmailBackend = _default_backend()
_pending: set[asyncio.Task] = set()


def set_email_backend(backend: EmailBackend) -> None:
    global _backend
    _backend = backend


async def _deliver(message: EmailMessage) -> None:
    try:
        await _backend.send(message)
    except Exception:
        logger.exception("Failed to send email %r to %s", message.subject, message.to)


def queue_email(message: EmailMessage) -> None:
    task = asyncio.create_task(_deliver(message))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def flush_emails() -> None:
    """Wait for queued deliveries (shutdown and tests)."""
    if _pending:
        await asyncio.gather(*list(_pending), return_exceptions=True)
