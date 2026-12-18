
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Iterator


# Nginx Combined Log format used by the WebShield Gateway.
LOG_PATTERN = re.compile(
    r'^(?P<client_ip>\S+) \S+ \S+ '
    r'\[(?P<time_local>[^\]]+)\] '
    r'"(?P<request>(?:\\.|[^"\\])*)" '
    r'(?P<status>\d{3}) '
    r'(?P<body_bytes_sent>\S+) '
    r'"(?P<referer>(?:\\.|[^"\\])*)" '
    r'"(?P<user_agent>(?:\\.|[^"\\])*)" '
    r'"(?P<forwarded_for>(?:\\.|[^"\\])*)"$'
)


@dataclass(frozen=True, slots=True)
class AccessLogEntry:
    client_ip: str
    timestamp: datetime
    method: str
    uri: str
    protocol: str
    status: int
    body_bytes_sent: int
    referer: str | None
    user_agent: str | None
    forwarded_for: str | None


def parse_access_log_line(line: str) -> AccessLogEntry:
    """Parse one Nginx Combined Log line."""

    line = line.rstrip("\r\n")
    match = LOG_PATTERN.match(line)

    if not match:
        raise ValueError("Line does not match Nginx Combined Log format")

    data = match.groupdict()

    request_parts = data["request"].split(" ", 2)

    if len(request_parts) != 3:
        raise ValueError("Invalid HTTP request format")

    method, uri, protocol = request_parts

    try:
        timestamp = datetime.strptime(
            data["time_local"],
            "%d/%b/%Y:%H:%M:%S %z"
        )

        status = int(data["status"])

        body_bytes_sent = (
            0 if data["body_bytes_sent"] == "-"
            else int(data["body_bytes_sent"])
        )

    except ValueError as exc:
        raise ValueError(f"Invalid log field: {exc}") from exc

    return AccessLogEntry(
        client_ip=data["client_ip"],
        timestamp=timestamp,
        method=method,
        uri=uri,
        protocol=protocol,
        status=status,
        body_bytes_sent=body_bytes_sent,
        referer=None if data["referer"] == "-" else data["referer"],
        user_agent=None if data["user_agent"] == "-" else data["user_agent"],
        forwarded_for=(
            None if data["forwarded_for"] == "-"
            else data["forwarded_for"]
        ),
    )


def iter_access_log(path: Path) -> Iterator[AccessLogEntry]:
    """Read and parse an Nginx Access Log file line by line."""

    with path.open("r", encoding="utf-8", errors="replace") as file:
        for line_number, raw_line in enumerate(file, start=1):
            if not raw_line.strip():
                continue

            try:
                yield parse_access_log_line(raw_line)
            except ValueError as exc:
                raise ValueError(
                    f"{path}:{line_number}: {exc}"
                ) from exc
