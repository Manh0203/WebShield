"""Forward WAF, rate-limit, and log-derived bot events to Backend /internal/events."""
import json
import hashlib
import os
import time
import urllib.error
import urllib.request
from collections import OrderedDict, deque
from datetime import datetime, timezone
from urllib.parse import urlsplit

BACKEND_URL = os.environ.get("BACKEND_INTERNAL_URL", "http://backend:8000/internal/events")
GATEWAY_KEY = os.environ.get("GATEWAY_KEY", "")
AUDIT_LOG_PATH = os.environ.get("MODSEC_AUDIT_LOG", "/var/log/modsecurity/audit.log")
ACCESS_LOG_PATH = os.environ.get("NGINX_API_ACCESS_LOG", "/var/log/modsecurity/nginx_api_access.log")
SITE_ACCESS_LOG_PATH = os.environ.get("NGINX_SITE_ACCESS_LOG", "/var/log/modsecurity/nginx_site_access.log")
EVENT_QUEUE_PATH = os.environ.get("EVENT_QUEUE_PATH", "/var/lib/log-adapter/pending.jsonl")
EVENT_QUEUE_RETENTION_DAYS = max(1, min(3650, int(os.environ.get("EVENT_QUEUE_RETENTION_DAYS", "30"))))
EVENT_QUEUE_MAX_EVENTS = 20000

_seen_request_ids: deque[str] = deque(maxlen=2000)

# These thresholds adapt PR 7's offline log scoring into the existing live
# adapter pipeline. Log-derived bot events are detections only; the backend's
# registration risk engine remains responsible for inline challenge/blocking.
BOT_WINDOW_SECONDS = 10.0
BOT_EVENT_COOLDOWN_SECONDS = 60.0
BOT_EVENT_SCORE_THRESHOLD = 60
BOT_MAX_CLIENTS = 10000
SUSPICIOUS_UA_TOKENS = (
    "curl/", "python-requests", "python-urllib", "scrapy",
    "go-http-client", "wget", "aiohttp", "httpie", "postman",
)


class AccessLogBotDetector:
    """Score recent API access-log behavior per client IP."""

    def __init__(self) -> None:
        self.windows: OrderedDict[str, deque[dict]] = OrderedDict()
        self.last_emitted: dict[str, float] = {}

    def observe(self, entry: dict, now: float | None = None) -> dict | None:
        client_ip = str(entry.get("client_ip") or "unknown")
        if client_ip == "unknown":
            return None

        now = time.time() if now is None else now
        event_time = str(entry.get("timestamp") or "")
        try:
            parsed_time = datetime.fromisoformat(event_time.replace("Z", "+00:00"))
            event_at = parsed_time.timestamp()
        except ValueError:
            event_at = now
        window = self.windows.pop(client_ip, deque())
        window.append({
            "at": event_at,
            "path": urlsplit(str(entry.get("path") or "/")).path or "/",
            "status": int(entry.get("status") or 200),
            "user_agent": str(entry.get("user_agent") or "").strip(),
        })
        cutoff = event_at - BOT_WINDOW_SECONDS
        while window and window[0]["at"] < cutoff:
            window.popleft()
        self.windows[client_ip] = window

        while len(self.windows) > BOT_MAX_CLIENTS:
            evicted_ip, _ = self.windows.popitem(last=False)
            self.last_emitted.pop(evicted_ip, None)

        requests = list(window)
        count = len(requests)
        paths = [request["path"] for request in requests]
        unique_paths = len(set(paths))
        repeated_requests = count - unique_paths
        # Match the handoff's bot heuristic: ignore 5xx because upstream
        # failures can be unrelated to client behavior.
        error_statuses = {403, 404, 429}
        error_ratio = sum(request["status"] in error_statuses for request in requests) / count
        user_agent = requests[-1]["user_agent"].casefold()

        score = 0
        signals: list[str] = []
        if count > 20:
            score += 35
            signals.append("high_request_rate")
        if unique_paths > 15:
            score += 20
            signals.append("many_unique_paths")
        if repeated_requests > 15:
            score += 15
            signals.append("repeated_requests")
        if count >= 10 and error_ratio >= 0.5:
            score += 15
            signals.append("high_error_ratio")
        if not user_agent:
            score += 10
            signals.append("missing_user_agent")
        elif any(token in user_agent for token in SUSPICIOUS_UA_TOKENS):
            score += 10
            signals.append("automation_user_agent")
        score = min(score, 100)

        # Nginx already emits a dedicated blocked event for 429. Include it in
        # the behavior window, but attach bot detections to a separate request.
        if score < BOT_EVENT_SCORE_THRESHOLD or int(entry.get("status") or 200) == 429:
            return None
        if event_at - self.last_emitted.get(client_ip, float("-inf")) < BOT_EVENT_COOLDOWN_SECONDS:
            return None

        self.last_emitted[client_ip] = event_at
        return {
            "timestamp": entry.get("timestamp") or _iso_now(),
            "protocol": entry.get("protocol"),
            "client_ip": client_ip,
            "method": str(entry.get("method") or "GET"),
            "path": urlsplit(str(entry.get("path") or "/api/")).path or "/api/",
            "status": int(entry.get("status") or 200),
            "action": "detected",
            "rule_id": "BOT-LOG-001",
            "rule_msg": f"Log-derived bot risk score {score}/100; signals: {', '.join(signals)}",
            "risk_score": score,
            "user_agent": str(entry.get("user_agent") or "")[:1024],
            "request_id": str(entry.get("request_id") or "") or None,
        }


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _post_event(payload: dict) -> bool:
    req_id = payload.get("request_id")
    if req_id and req_id in _seen_request_ids:
        return True

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        BACKEND_URL,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Gateway-Key": GATEWAY_KEY,
        },
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                if 200 <= resp.status < 300:
                    if req_id:
                        _seen_request_ids.append(req_id)
                    return True
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            print(f"[log-adapter] forward attempt {attempt + 1} failed: {exc}")
            time.sleep(1.0)
    return False


class DurableEventQueue:
    """Persist events before sending so backend downtime does not drop them."""

    def __init__(self, path: str) -> None:
        self.path = path
        self.pending: deque[dict] = deque()
        self.keys: set[str] = set()
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    try:
                        payload = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if isinstance(payload, dict) and not self._expired(payload):
                        self._remember(payload)
            self._rewrite()

    @staticmethod
    def _expired(payload: dict) -> bool:
        try:
            timestamp = datetime.fromisoformat(str(payload["timestamp"]).replace("Z", "+00:00"))
        except (KeyError, ValueError):
            return True
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)
        age = datetime.now(timezone.utc) - timestamp.astimezone(timezone.utc)
        return age.total_seconds() > EVENT_QUEUE_RETENTION_DAYS * 86400

    @staticmethod
    def _key(payload: dict) -> str:
        canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def _remember(self, payload: dict) -> None:
        self.pending.append(payload)
        self.keys.add(self._key(payload))

    def enqueue(self, payload: dict) -> None:
        if self._expired(payload):
            return
        key = self._key(payload)
        if key in self.keys:
            return
        if len(self.pending) >= EVENT_QUEUE_MAX_EVENTS:
            print(f"[log-adapter] durable queue full ({EVENT_QUEUE_MAX_EVENTS}); event was not queued")
            return
        with open(self.path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(payload, ensure_ascii=False) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        self._remember(payload)

    def flush(self, max_events: int = 100) -> None:
        sent = 0
        retained = deque(payload for payload in self.pending if not self._expired(payload))
        expired = len(retained) != len(self.pending)
        if expired:
            self.pending = retained
            self.keys = {self._key(payload) for payload in self.pending}
        while self.pending and sent < max_events:
            payload = self.pending[0]
            if not _post_event(payload):
                break
            self.pending.popleft()
            self.keys.discard(self._key(payload))
            sent += 1
        if sent or expired:
            self._rewrite()

    def _rewrite(self) -> None:
        temporary_path = f"{self.path}.tmp"
        with open(temporary_path, "w", encoding="utf-8") as fh:
            for payload in self.pending:
                fh.write(json.dumps(payload, ensure_ascii=False) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(temporary_path, self.path)


def parse_modsec_line(line: str) -> dict | None:
    line = line.strip()
    if not line:
        return None
    try:
        raw = json.loads(line)
    except json.JSONDecodeError:
        return None

    if not isinstance(raw, dict):
        return None
    tx = raw.get("transaction")
    if not isinstance(tx, dict):
        return None

    req = tx.get("request") or {}
    resp = tx.get("response") or {}
    if not isinstance(req, dict) or not isinstance(resp, dict):
        return None
    headers = req.get("headers") or {}
    if not isinstance(headers, dict):
        return None
    messages = tx.get("messages") or []

    rule_ids: list[str] = []
    rule_messages: list[str] = []
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        details = msg.get("details") or {}
        if not isinstance(details, dict):
            details = {}
        candidate_id = details.get("ruleId")
        if candidate_id is not None:
            normalized_id = str(candidate_id)
            if normalized_id not in rule_ids:
                rule_ids.append(normalized_id)
        candidate_message = msg.get("message") or details.get("msg")
        if candidate_message:
            normalized_message = str(candidate_message)
            if normalized_message not in rule_messages:
                rule_messages.append(normalized_message)
    if not rule_ids and not rule_messages:
        return None

    # Prefer the attack family rule over CRS's final anomaly-score rule (949xxx).
    rule_id = next((item for item in rule_ids if item.startswith(("941", "942"))), None)
    rule_id = rule_id or (rule_ids[0] if rule_ids else None)
    rule_msg = "; ".join(rule_ids + rule_messages)[:2000] or None

    try:
        status = int(resp.get("http_code") or 403)
    except (ValueError, TypeError):
        return None
    action = "blocked" if status in (403, 406, 429) else "detected"
    version = str(req.get("http_version") or "").removeprefix("HTTP/")
    protocol = {"1.0":"HTTP/1.0","1.1":"HTTP/1.1","2":"HTTP/2","2.0":"HTTP/2","3":"HTTP/3"}.get(version)
    ua = headers.get("User-Agent") or headers.get("user-agent") or ""
    req_id = tx.get("unique_id")

    ts = tx.get("time_stamp")
    timestamp = _iso_now()
    if isinstance(ts, str) and ts:
        try:
            dt = datetime.strptime(ts.split(".")[0], "%a %b %d %H:%M:%S %Y").replace(tzinfo=timezone.utc)
            timestamp = dt.isoformat().replace("+00:00", "Z")
        except ValueError:
            pass

    return {
        "timestamp": timestamp,
        "protocol": protocol,
        "client_ip": str(tx.get("client_ip") or "unknown"),
        "method": str(req.get("method") or "GET"),
        # Do not persist query parameters; they can contain secrets or student data.
        "path": str(req.get("uri") or "/").split("?", 1)[0][:2048] or "/",
        "status": status,
        "action": action,
        "rule_id": rule_id,
        "rule_msg": rule_msg,
        "user_agent": str(ua)[:1024],
        "request_id": str(req_id) if req_id else None,
    }


def parse_nginx_access_entry(line: str) -> dict | None:
    line = line.strip()
    if not line:
        return None
    try:
        entry = json.loads(line)
    except json.JSONDecodeError:
        return None
    if not isinstance(entry, dict):
        return None

    try:
        status = int(entry.get("status") or 200)
    except (TypeError, ValueError):
        return None

    return {
        "timestamp": entry.get("timestamp") or _iso_now(),
        "protocol": entry.get("protocol"),
        "client_ip": str(entry.get("client_ip") or "unknown"),
        "method": str(entry.get("method") or "GET"),
        "path": str(entry.get("path") or "/api/").split("?", 1)[0][:2048],
        "upstream_status": str(entry.get("upstream_status") or "-"),
        "status": status,
        "user_agent": str(entry.get("user_agent") or "")[:1024],
        "request_id": str(entry.get("request_id") or "") or None,
    }


def parse_nginx_access_line(line: str) -> dict | None:
    entry = parse_nginx_access_entry(line)
    if not entry or entry["status"] != 429 or entry["upstream_status"] != "-":
        return None

    return {
        "timestamp": entry["timestamp"],
        "protocol": entry.get("protocol"),
        "client_ip": entry["client_ip"],
        "method": entry["method"],
        "path": entry["path"],
        "status": 429,
        "action": "blocked",
        "rule_id": "NGX-LIMIT",
        "rule_msg": "Nginx limit_req_zone threshold exceeded (429)",
        "user_agent": entry["user_agent"],
        "request_id": entry["request_id"],
    }


class FileTailer:
    def __init__(self, path: str):
        self.path = path
        self.offset = 0
        self.inode = None
        self.checkpoint = EVENT_QUEUE_PATH + "." + os.path.basename(path) + ".cursor"
        try:
            with open(self.checkpoint, encoding="ascii") as cursor:
                self.inode, self.offset = map(int, cursor.read().split())
        except (OSError, ValueError):
            pass
        self.saved = (self.inode, self.offset)

    def save_position(self) -> None:
        position = (self.inode, self.offset)
        if position == self.saved or self.inode is None:
            return
        temporary = self.checkpoint + ".tmp"
        with open(temporary, "w", encoding="ascii") as cursor:
            cursor.write(f"{self.inode} {self.offset}")
        os.replace(temporary, self.checkpoint)
        self.saved = position

    def read_new_lines(self) -> list[str]:
        if not os.path.exists(self.path):
            return []
        try:
            st = os.stat(self.path)
            if self.inode != st.st_ino or st.st_size < self.offset:
                self.inode = st.st_ino
                self.offset = 0
            with open(self.path, "r", encoding="utf-8", errors="replace") as fh:
                fh.seek(self.offset)
                lines = []
                for _ in range(500):
                    line = fh.readline()
                    if not line.endswith("\n"):
                        break
                    lines.append(line)
                    self.offset = fh.tell()
            return lines
        except OSError:
            return []


def main() -> None:
    print(f"[log-adapter] watching {AUDIT_LOG_PATH} and {ACCESS_LOG_PATH} -> {BACKEND_URL}")
    modsec_tailer = FileTailer(AUDIT_LOG_PATH)
    access_tailers = [FileTailer(ACCESS_LOG_PATH), FileTailer(SITE_ACCESS_LOG_PATH)]
    bot_detector = AccessLogBotDetector()
    event_queue = DurableEventQueue(EVENT_QUEUE_PATH)

    while True:
        # Leave enough queue space for one audit and two access log batches.
        if len(event_queue.pending) + 2500 > EVENT_QUEUE_MAX_EVENTS and EVENT_QUEUE_MAX_EVENTS >= 2500:
            event_queue.flush()
            time.sleep(0.5)
            continue
        for line in modsec_tailer.read_new_lines():
            payload = parse_modsec_line(line)
            if payload:
                event_queue.enqueue(payload)

        for access_tailer in access_tailers:
            for line in access_tailer.read_new_lines():
                entry = parse_nginx_access_entry(line)
                if not entry:
                    continue
                rate_limit_event = parse_nginx_access_line(line)
                if rate_limit_event:
                    event_queue.enqueue(rate_limit_event)
                bot_event = bot_detector.observe(entry)
                if bot_event:
                    event_queue.enqueue(bot_event)
                elif (
                    entry["method"] == "GET"
                    and entry["path"] in {"/", "/index.html"}
                    and entry["status"] in {200, 304}
                    and entry["request_id"]
                ):
                    # Record page visits without filling the SOC feed with static assets.
                    entry.pop("upstream_status")
                    event_queue.enqueue({
                        **entry,
                        "action": "allowed",
                        "rule_id": "SITE-VISIT",
                        "rule_msg": "Web portal opened",
                    })

        # Advance cursors only after the events are durable.
        for tailer in [modsec_tailer, *access_tailers]:
            tailer.save_position()
        event_queue.flush()

        time.sleep(0.5)


if __name__ == "__main__":
    main()
