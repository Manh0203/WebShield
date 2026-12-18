from __future__ import annotations

from dataclasses import dataclass

import config


@dataclass(frozen=True, slots=True)
class BehaviorFeatures:
    """Behavior metrics extracted from requests belonging to one client."""

    requests_in_window: int
    unique_paths: int
    repeated_requests: int
    error_ratio: float
    user_agent: str | None


@dataclass(frozen=True, slots=True)
class RiskAssessment:
    """Result of bot risk evaluation."""

    score: int
    classification: str
    signals: tuple[str, ...]


def assess_risk(features: BehaviorFeatures) -> RiskAssessment:
    """Calculate a bot risk score from behavioral features."""

    if features.requests_in_window < 0:
        raise ValueError("requests_in_window cannot be negative")

    if features.unique_paths < 0 or features.repeated_requests < 0:
        raise ValueError("Request counters cannot be negative")

    if not 0.0 <= features.error_ratio <= 1.0:
        raise ValueError("error_ratio must be between 0.0 and 1.0")

    score = 0
    signals: list[str] = []

    # 1. High request rate.
    if features.requests_in_window > config.HIGH_REQUEST_RATE:
        score += config.WEIGHT_HIGH_REQUEST_RATE
        signals.append("high_request_rate")

    # 2. Accessing many different paths.
    if features.unique_paths > config.HIGH_UNIQUE_PATHS:
        score += config.WEIGHT_MANY_UNIQUE_PATHS
        signals.append("many_unique_paths")

    # 3. Repeated access to the same resource.
    if features.repeated_requests > config.HIGH_REPEATED_REQUESTS:
        score += config.WEIGHT_REPEATED_REQUESTS
        signals.append("repeated_requests")

    # 4. High ratio of suspicious HTTP responses.
    if (
        features.requests_in_window
        >= config.MIN_REQUESTS_FOR_ERROR_RATIO
        and features.error_ratio >= config.HIGH_ERROR_RATIO
    ):
        score += config.WEIGHT_HIGH_ERROR_RATIO
        signals.append("high_error_ratio")

    # 5. User-Agent analysis.
    user_agent = (features.user_agent or "").strip().casefold()

    if not user_agent:
        score += config.WEIGHT_MISSING_USER_AGENT
        signals.append("missing_user_agent")
    elif any(
        token in user_agent
        for token in config.SUSPICIOUS_USER_AGENT_TOKENS
    ):
        score += config.WEIGHT_SUSPICIOUS_USER_AGENT
        signals.append("automation_user_agent")

    # Keep the score within the configured range.
    score = min(score, config.MAX_RISK_SCORE)

    # Classification.
    if score <= config.NORMAL_MAX_SCORE:
        classification = "normal"
    elif score <= config.SUSPICIOUS_MAX_SCORE:
        classification = "suspicious"
    else:
        classification = "likely_bot"

    return RiskAssessment(
        score=score,
        classification=classification,
        signals=tuple(signals),
    )