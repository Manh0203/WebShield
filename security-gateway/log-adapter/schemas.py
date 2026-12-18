
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime


@dataclass(slots=True)
class HttpDetails:
    """Normalized HTTP request and response information."""

    method: str | None = None
    uri: str | None = None
    host: str | None = None
    status: int | None = None
    user_agent: str | None = None
    referer: str | None = None


@dataclass(slots=True)
class SecurityDetails:
    """Security analysis information from Gateway logs."""

    action: str = "observed"
    rule_ids: list[str] = field(default_factory=list)
    anomaly_score: int | None = None
    messages: list[str] = field(default_factory=list)


@dataclass(slots=True)
class SecurityEvent:
    """
    Common internal event schema for WebShield AI.

    This schema is owned by SV3 and is not yet the official
    Security Event API contract of SV2.
    """

    event_source: str
    event_type: str
    timestamp: str

    event_id: str | None = None
    client_ip: str | None = None

    http: HttpDetails = field(default_factory=HttpDetails)
    security: SecurityDetails = field(default_factory=SecurityDetails)

    schema_version: str = "1.0"

    def __post_init__(self) -> None:
        allowed_sources = {
            "nginx",
            "modsecurity",
            "bot_detection",
        }

        allowed_types = {
            "http_access",
            "waf_detection",
            "gateway_error",
            "bot_detection",
            "rate_limit",
            "access_denied",
        }

        allowed_actions = {
            "observed",
            "blocked",
            "unknown",
        }

        if self.event_source not in allowed_sources:
            raise ValueError(
                f"Unsupported event source: {self.event_source}"
            )

        if self.event_type not in allowed_types:
            raise ValueError(
                f"Unsupported event type: {self.event_type}"
            )

        if self.security.action not in allowed_actions:
            raise ValueError(
                f"Unsupported security action: {self.security.action}"
            )

        try:
            datetime.fromisoformat(
                self.timestamp.replace("Z", "+00:00")
            )
        except ValueError as exc:
            raise ValueError("Invalid ISO 8601 timestamp") from exc

        if self.http.status is not None:
            if not 100 <= self.http.status <= 599:
                raise ValueError("Invalid HTTP status code")

        if self.security.anomaly_score is not None:
            if self.security.anomaly_score < 0:
                raise ValueError("Anomaly score cannot be negative")

    def to_dict(self) -> dict:
        """Convert the event into a JSON-serializable dictionary."""
        return asdict(self)
