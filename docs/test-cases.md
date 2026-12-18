# WebShield AI — End-to-End Test Cases

## Gateway Unit Tests
Run the self-contained adapter/configuration suite from the repository root:

```bash
python -m unittest discover -s security-gateway/log-adapter/tests -v
```

The suite covers access-log bot scoring, 5xx exclusion, query stripping, ModSecurity rule aggregation, durable event spooling, headers, metrics allow/deny configuration, body/method hardening, and the optional TLS template. Runtime TLS still requires certificate files in the configured certificate directory.

## Gateway Runtime Checks
- `GET /healthz` should return `200` through the image health endpoint.
- `GET /metrics/nginx` should return `403` outside `METRICS_ALLOW_FROM` and Nginx status only from an allowed source.
- `TRACE /` should return `405`; an 11 MiB body should return `413`.
- With production TLS configured, `https://localhost:8443/healthz` should negotiate TLS 1.2 or 1.3.

1. **Docker Compose Startup & Health**:
   - Run `docker compose up -d --build`.
   - `GET http://localhost:8080/api/health` returns `200 {"status": "ok"}`.
   - Direct host ports `8000` and `5432` are not published; `http://localhost:8080/internal/events` returns `404`.
2. **Authentication & Session Revocation**:
   - `POST /api/auth/login` with `sv001` / `Student@123` returns `200` + JWT.
   - `POST /api/auth/logout` returns `200`; reusing the same token on `GET /api/auth/me` returns `401 UNAUTHORIZED`.
   - Revoking another session via `DELETE /api/me/sessions/{id}` invalidates that session in PostgreSQL and records a `SESSION_REVOKED` event.
3. **SQL Injection & XSS (Gateway WAF → Log Adapter → PostgreSQL)**:
   - Trigger `GET http://localhost:8080/api/courses?q=' OR 1=1--` (or run SQLi in Attack Simulator).
   - Gateway returns `403`; `log-adapter` forwards the ModSecurity JSON audit log to `POST /internal/events`; event appears in Admin SOC Events (`type: "sqli"`, `source: "gateway"`, `rule_id: "942100"`).
   - Repeat with `<script>alert(1)</script>` (`type: "xss"`, `rule_id: "941100"`).
4. **Course Registration Bot Burst & CAPTCHA Challenge**:
   - Send rapid `POST /api/registrations` requests (or click **Simulate Bot Burst**).
   - Backend scores request rate + interval regularity and returns `429 CHALLENGE_REQUIRED`.
   - Completing the Shield CAPTCHA calls `POST /api/challenge/verify` and restores normal registration.
5. **Brute-Force Login Protection**:
   - Send ≥ 5 failed `POST /api/auth/login` attempts for `sv001` within 60s.
   - Backend returns `429 TOO_MANY_REQUESTS` (`retry_after: 15`), logs `brute_force`, and creates a `high` alert in Student Security Center.
6. **Dynamic Settings Persistence & Blocklist**:
   - Update thresholds/mode in Admin SOC (`PUT /api/admin/settings`), reload page, and confirm values persist in PostgreSQL.
   - Block a user/IP via `POST /api/admin/blocked`; confirm subsequent access returns `403 BLOCKED`.
