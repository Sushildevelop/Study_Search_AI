from dataclasses import dataclass


@dataclass(frozen=True)
class ClientInfo:
    """Where a request came from; recorded on sessions and audit events."""

    ip_address: str | None = None
    user_agent: str | None = None
