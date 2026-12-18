
"""
Configuration for WebShield AI Bot Detection Engine.
"""

# Time window used to analyze request behavior.
WINDOW_SECONDS = 10

# Request behavior thresholds.
HIGH_REQUEST_RATE = 20
HIGH_UNIQUE_PATHS = 15
HIGH_REPEATED_REQUESTS = 15

# Error response analysis.
MIN_REQUESTS_FOR_ERROR_RATIO = 10
HIGH_ERROR_RATIO = 0.50

# Risk scoring weights.
WEIGHT_HIGH_REQUEST_RATE = 35
WEIGHT_MANY_UNIQUE_PATHS = 20
WEIGHT_REPEATED_REQUESTS = 15
WEIGHT_HIGH_ERROR_RATIO = 15
WEIGHT_SUSPICIOUS_USER_AGENT = 10
WEIGHT_MISSING_USER_AGENT = 10

# Classification thresholds.
NORMAL_MAX_SCORE = 29
SUSPICIOUS_MAX_SCORE = 59

MAX_RISK_SCORE = 100

# Known automation clients.
# These indicators are weak signals, not proof of malicious behavior.
SUSPICIOUS_USER_AGENT_TOKENS = (
    "curl/",
    "python-requests",
    "python-urllib",
    "scrapy",
    "go-http-client",
    "wget",
    "aiohttp",
)
