
from __future__ import annotations

import argparse
import json
import sys

from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

import config
from log_parser import AccessLogEntry, iter_access_log
from risk_scoring import BehaviorFeatures, assess_risk


# These statuses are suspicious behavior signals.
# HTTP 502 is excluded because it may indicate an upstream outage.
SUSPICIOUS_STATUSES = {403, 404, 429}


@dataclass(frozen=True, slots=True)
class BotFinding:
    client_ip: str
    risk_score: int
    classification: str
    signals: tuple[str, ...]
    requests_in_window: int
    unique_paths: int
    repeated_requests: int
    error_ratio: float
    user_agent: str | None
    window_start: str
    window_end: str


def get_path(uri: str) -> str:
    """Return URL path without query parameters."""
    return urlsplit(uri).path or "/"


def analyze_client(entries: list[AccessLogEntry]) -> BotFinding:
    """Find the highest-risk time window for one client IP."""

    entries = sorted(entries, key=lambda entry: entry.timestamp)

    best_finding: BotFinding | None = None
    left = 0

    for right, current in enumerate(entries):

        while (
            left <= right
            and (
                current.timestamp - entries[left].timestamp
            ).total_seconds() > config.WINDOW_SECONDS
        ):
            left += 1

        window = entries[left:right + 1]

        if not window:
            continue

        path_counts = Counter(
            get_path(entry.uri)
            for entry in window
        )

        unique_paths = len(path_counts)
        repeated_requests = max(path_counts.values()) - 1

        user_agents = [
            entry.user_agent
            for entry in window
            if entry.user_agent
        ]

        user_agent = (
            Counter(user_agents).most_common(1)[0][0]
            if user_agents
            else None
        )

        error_count = sum(
            entry.status in SUSPICIOUS_STATUSES
            for entry in window
        )

        error_ratio = error_count / len(window)

        features = BehaviorFeatures(
            requests_in_window=len(window),
            unique_paths=unique_paths,
            repeated_requests=repeated_requests,
            error_ratio=error_ratio,
            user_agent=user_agent,
        )

        assessment = assess_risk(features)

        finding = BotFinding(
            client_ip=current.client_ip,
            risk_score=assessment.score,
            classification=assessment.classification,
            signals=assessment.signals,
            requests_in_window=len(window),
            unique_paths=unique_paths,
            repeated_requests=repeated_requests,
            error_ratio=round(error_ratio, 3),
            user_agent=user_agent,
            window_start=window[0].timestamp.isoformat(),
            window_end=current.timestamp.isoformat(),
        )

        if (
            best_finding is None
            or finding.risk_score > best_finding.risk_score
            or (
                finding.risk_score == best_finding.risk_score
                and finding.requests_in_window
                > best_finding.requests_in_window
            )
        ):
            best_finding = finding

    if best_finding is None:
        raise ValueError("Cannot analyze an empty request list")

    return best_finding


def detect_bots(
    entries: list[AccessLogEntry],
) -> list[BotFinding]:
    """Group requests by client IP and analyze each client."""

    clients: dict[str, list[AccessLogEntry]] = defaultdict(list)

    for entry in entries:
        clients[entry.client_ip].append(entry)

    findings = [
        analyze_client(client_entries)
        for client_entries in clients.values()
    ]

    return sorted(
        findings,
        key=lambda finding: finding.risk_score,
        reverse=True,
    )


def build_json_report(
    entries: list[AccessLogEntry],
    findings: list[BotFinding],
) -> dict:
    """Build a machine-readable bot detection report."""

    return {
        "engine": "WebShield AI Bot Detection",
        "version": "1.0",
        "analysis": {
            "total_requests": len(entries),
            "unique_clients": len(findings),
            "window_seconds": config.WINDOW_SECONDS,
        },
        "findings": [
            {
                "client_ip": finding.client_ip,
                "risk_score": finding.risk_score,
                "classification": finding.classification,
                "signals": list(finding.signals),
                "metrics": {
                    "requests_in_window": finding.requests_in_window,
                    "unique_paths": finding.unique_paths,
                    "repeated_requests": finding.repeated_requests,
                    "error_ratio": finding.error_ratio,
                },
                "user_agent": finding.user_agent,
                "window": {
                    "start": finding.window_start,
                    "end": finding.window_end,
                },
            }
            for finding in findings
        ],
    }


def render_text_report(
    entries: list[AccessLogEntry],
    findings: list[BotFinding],
) -> str:
    """Build a human-readable report."""

    lines = [
        "=" * 60,
        "WEBSHIELD AI - BOT DETECTION REPORT",
        "=" * 60,
        f"Total requests analyzed: {len(entries)}",
        f"Unique client IPs: {len(findings)}",
        f"Analysis window: {config.WINDOW_SECONDS} seconds",
    ]

    for finding in findings:
        lines.extend([
            "",
            "-" * 60,
            f"Client IP       : {finding.client_ip}",
            f"Risk Score      : {finding.risk_score}/100",
            f"Classification  : {finding.classification}",
            f"Requests/window : {finding.requests_in_window}",
            f"Unique paths    : {finding.unique_paths}",
            f"Repeated access : {finding.repeated_requests}",
            f"Error ratio     : {finding.error_ratio:.1%}",
            f"User-Agent      : {finding.user_agent or 'Missing'}",
            f"Window start    : {finding.window_start}",
            f"Window end      : {finding.window_end}",
            "Signals         : "
            + (
                ", ".join(finding.signals)
                if finding.signals
                else "None"
            ),
        ])

    lines.append("=" * 60)
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="WebShield AI - Bot Detection Engine"
    )

    parser.add_argument(
        "access_log",
        nargs="?",
        type=Path,
        default=Path("security-gateway/logs/nginx/access.log"),
        help="Path to Nginx Combined Access Log",
    )

    parser.add_argument(
        "--format",
        choices=("text", "json"),
        default="text",
        help="Report output format",
    )

    parser.add_argument(
        "--output",
        type=Path,
        help="Optional report output file",
    )

    args = parser.parse_args()

    try:
        entries = list(iter_access_log(args.access_log))

        if not entries:
            print("No access log entries found.", file=sys.stderr)
            return 1

        findings = detect_bots(entries)

        if args.format == "json":
            report = build_json_report(entries, findings)
            output = json.dumps(
                report,
                ensure_ascii=False,
                indent=2,
            )
        else:
            output = render_text_report(entries, findings)

        if args.output:
            args.output.parent.mkdir(
                parents=True,
                exist_ok=True,
            )
            args.output.write_text(
                output + "\n",
                encoding="utf-8",
            )
            print(f"Report saved: {args.output}")
        else:
            print(output)

    except (OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
