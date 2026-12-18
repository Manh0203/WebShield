from __future__ import annotations

from pathlib import Path
from typing import Iterator

from log_parser import iter_access_log
from schemas import HttpDetails, SecurityDetails, SecurityEvent


def convert_access_entry(entry) -> SecurityEvent:
    """Convert one Nginx Access Log entry into a normalized event."""

    return SecurityEvent(
        event_source="nginx",
        event_type="http_access",
        timestamp=entry.timestamp.isoformat(),
        client_ip=entry.client_ip,
        http=HttpDetails(
            method=entry.method,
            uri=entry.uri,
            host=None,
            status=entry.status,
            user_agent=entry.user_agent,
            referer=entry.referer,
        ),
        security=SecurityDetails(
            action="observed",
        ),
    )


def iter_access_events(
    access_log_path: Path,
) -> Iterator[SecurityEvent]:
    """Read Nginx Access Log and yield normalized events."""

    for entry in iter_access_log(access_log_path):
        yield convert_access_entry(entry)


def read_access_events(
    access_log_path: Path,
) -> list[SecurityEvent]:
    """Read all Nginx Access Log entries."""

    return list(iter_access_events(access_log_path))