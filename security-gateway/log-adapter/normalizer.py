
from __future__ import annotations

import json

from datetime import datetime
from typing import Iterable

from schemas import SecurityEvent


def merge_events(
    access_events: Iterable[SecurityEvent],
    modsecurity_events: Iterable[SecurityEvent],
) -> list[SecurityEvent]:
    """
    Merge normalized events from Nginx and ModSecurity.

    Events are preserved separately because the two sources
    provide different information about the same HTTP request.
    """

    events = [
        *access_events,
        *modsecurity_events,
    ]

    def sort_key(event: SecurityEvent) -> datetime:
        return datetime.fromisoformat(
            event.timestamp.replace("Z", "+00:00")
        )

    return sorted(events, key=sort_key)


def serialize_events(
    events: Iterable[SecurityEvent],
) -> str:
    """Serialize normalized events as a JSON array."""

    payload = [
        event.to_dict()
        for event in events
    ]

    return json.dumps(
        payload,
        ensure_ascii=False,
        indent=2,
    )


def validate_serialized_events(data: str) -> int:
    """Validate serialized JSON and return event count."""

    payload = json.loads(data)

    if not isinstance(payload, list):
        raise ValueError("Expected a JSON array")

    for index, event in enumerate(payload):
        if not isinstance(event, dict):
            raise ValueError(
                f"Event at index {index} must be an object"
            )

        required_fields = {
            "schema_version",
            "event_source",
            "event_type",
            "timestamp",
            "http",
            "security",
        }

        missing = required_fields - event.keys()

        if missing:
            raise ValueError(
                f"Event {index} is missing fields: "
                f"{sorted(missing)}"
            )

    return len(payload)
