
from __future__ import annotations

import json
import re

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from schemas import (
    HttpDetails,
    SecurityDetails,
    SecurityEvent,
)


ANOMALY_SCORE_PATTERN = re.compile(
    r"Total Score:\s*(\d+)",
    re.IGNORECASE,
)


def parse_audit_timestamp(value: str) -> str:
    """Convert ModSecurity timestamp into ISO 8601 UTC."""

    try:
        parsed = datetime.fromisoformat(
            value.replace("Z", "+00:00")
        )
    except ValueError:
        try:
            parsed = datetime.strptime(
                value,
                "%a %b %d %H:%M:%S %Y",
            ).replace(tzinfo=timezone.utc)
        except ValueError as exc:
            raise ValueError(
                f"Unsupported audit timestamp: {value}"
            ) from exc

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc).isoformat()


def get_header(
    headers: dict[str, Any],
    name: str,
) -> str | None:
    """Read an HTTP header without case sensitivity."""

    for key, value in headers.items():
        if key.casefold() == name.casefold():
            return str(value)

    return None


def extract_security_details(
    messages: list[dict[str, Any]],
) -> SecurityDetails:
    """Extract rule IDs, messages and anomaly score."""

    rule_ids: list[str] = []
    descriptions: list[str] = []
    anomaly_score: int | None = None

    for item in messages:
        message = item.get("message")

        if message:
            descriptions.append(str(message))

            match = ANOMALY_SCORE_PATTERN.search(
                str(message)
            )

            if match:
                anomaly_score = int(match.group(1))

        details = item.get("details") or {}
        rule_id = details.get("ruleId")

        if rule_id is not None:
            normalized_id = str(rule_id)

            if normalized_id not in rule_ids:
                rule_ids.append(normalized_id)

    return SecurityDetails(
        action="observed",
        rule_ids=rule_ids,
        anomaly_score=anomaly_score,
        messages=descriptions,
    )



def convert_audit_record(
    record: dict[str, Any],
) -> SecurityEvent:
    """Convert one ModSecurity JSON transaction into a SecurityEvent."""

    transaction = record.get("transaction")

    if not isinstance(transaction, dict):
        raise ValueError("Missing transaction object")

    request = transaction.get("request") or {}
    response = transaction.get("response") or {}

    if not isinstance(request, dict):
        request = {}

    if not isinstance(response, dict):
        response = {}

    headers = request.get("headers") or {}

    if not isinstance(headers, dict):
        headers = {}

    messages = transaction.get("messages") or []

    if not isinstance(messages, list):
        messages = []

    security = extract_security_details(messages)

    try:
        status = (
            int(response["http_code"])
            if response.get("http_code") is not None
            else None
        )
    except (ValueError, TypeError) as exc:
        raise ValueError("Invalid HTTP response status") from exc

    timestamp = transaction.get("time_stamp")

    if not timestamp:
        raise ValueError("Missing transaction timestamp")

    interrupted = transaction.get("is_interrupted") is True
    has_rules = bool(security.rule_ids)

    # Classify the event according to the observed transaction.
    # event_source identifies the log source, not necessarily
    # the component responsible for generating the HTTP response.

    if has_rules:
        event_type = "waf_detection"
        security.action = "blocked" if interrupted else "observed"

    elif status == 429:
        event_type = "rate_limit"
        security.action = "blocked"

    elif status in {401, 403}:
        event_type = "access_denied"
        security.action = "blocked"

    elif status is not None and 500 <= status <= 599:
        event_type = "gateway_error"
        security.action = "observed"

    else:
        event_type = "http_access"
        security.action = "observed"

    return SecurityEvent(
        event_source="modsecurity",
        event_type=event_type,
        timestamp=parse_audit_timestamp(str(timestamp)),
        event_id=transaction.get("unique_id"),
        client_ip=transaction.get("client_ip"),
        http=HttpDetails(
            method=request.get("method"),
            uri=request.get("uri"),
            host=request.get("hostname"),
            status=status,
            user_agent=get_header(headers, "User-Agent"),
            referer=get_header(headers, "Referer"),
        ),
        security=security,
    )



def iter_modsecurity_events(
    audit_log_path: Path,
) -> Iterator[SecurityEvent]:
    """Read JSON Lines from ModSecurity Audit Log."""

    with audit_log_path.open(
        "r",
        encoding="utf-8",
        errors="replace",
    ) as file:

        for line_number, line in enumerate(file, start=1):
            if not line.strip():
                continue

            try:
                record = json.loads(line)

                if not isinstance(record, dict):
                    raise ValueError("Expected JSON object")

                yield convert_audit_record(record)

            except (json.JSONDecodeError, ValueError) as exc:
                raise ValueError(
                    f"{audit_log_path}:{line_number}: {exc}"
                ) from exc


def read_modsecurity_events(
    audit_log_path: Path,
) -> list[SecurityEvent]:
    """Read all ModSecurity transactions."""

    return list(iter_modsecurity_events(audit_log_path))
