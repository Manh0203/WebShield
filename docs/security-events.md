# WebShield AI — Security Events & Telemetry Specification

## 1. Event Sources & Normalization
- **`gateway`**: Sent by `log-adapter` via `POST /internal/events` (authenticated with `X-Gateway-Key`).
  - Query strings are removed before gateway events are persisted; access logs use `$uri` instead of `$request_uri`.
  - Security events, login history, alerts, and queued events older than `SECURITY_EVENT_RETENTION_DAYS` (default 30) are purged. The adapter retries from a persistent queue capped at 20,000 events; a full queue emits an explicit warning. The raw ModSecurity audit log still contains request data inside the private Docker volume and needs an operator-managed rotation/retention policy.
  - ModSecurity `942xxx` → `type: "sqli"`, `risk_score: 95` (blocked) / `75` (detected), `severity: "high"`
  - ModSecurity `941xxx` → `type: "xss"`, `risk_score: 88` (blocked) / `68` (detected), `severity: "high"`
  - Nginx `limit_req` (`429`) → `type: "rate_limit"`, `risk_score: 62`, `severity: "medium"`, `rule_id: "NGX-LIMIT"`
  - Nginx access-log behavior (10-second window) → `type: "bot"`, `rule_id: "BOT-LOG-001"`, risk score and signal summary; detection only, does not itself block requests
- **`backend`**: Recorded directly by FastAPI risk engine and audit middleware.
  - `POST /api/registrations` bot scoring → `type: "bot"`, `rule_id: "BOT-042"` (`delayed`, `challenged`, or `blocked`)
  - `POST /api/auth/login` ≥ 5 failures/60s → `type: "brute_force"`, `rule_id: "AUTH-108"`
  - Dynamic `rate_limit_per_minute` exceeded → `type: "rate_limit"`, `rule_id: "RATE-LIMIT-PER-MIN"`
- Successful public API calls (`< 400`, excluding `/api/admin/*`, `/api/health`, and docs) → `type: "other"`, `action: "allowed"`, `risk_score: 0`, `severity: "low"`. The audit middleware records them, except when a risk decision already has the same `X-Request-ID`.
- ModSecurity edge events with a matching request ID replace the generic allowed row, preventing a detected or blocked request from counting twice.
- API and bot rolling-window activity is stored in PostgreSQL (`risk_activities`); short-lived challenge grants are stored in `risk_challenges`. The retention worker removes activity rows after 24 hours and expired challenge grants.

## 2. Dashboard Stats Mapping (`/api/admin/stats`)
- `allowed`: `action == "allowed"`
- `suspicious`: `action IN ("detected", "delayed", "challenged")`
- `blocked`: `action == "blocked"`
- `total_requests`: `allowed + suspicious + blocked`; successful public API calls are recorded once, and edge blocks are ingested from Gateway logs.
- `by_type`: counts across `{ sqli, xss, brute_force, bot, other }` (excluding zero-risk `allowed` baseline traffic; `rate_limit` is folded into `other` to preserve the 5-key v0.2 contract).

## 3. Severity Values
Consistent with the PostgreSQL `check_event_severity` constraint and API contract v0.2, `severity` is strictly one of `low`, `medium`, or `high`.
