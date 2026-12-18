# WebShield AI — System Architecture (v0.2)

## 1. Service Topology (Docker Internal Bridge Network)
Only `gateway` publishes port `8080:8080` to the host. `frontend`, `backend`, `db`, and `log-adapter` communicate strictly over the internal Docker bridge network. Alembic migrations run before FastAPI starts and adopt existing `create_all` databases without resetting their volumes:

```
Browser (http://localhost:8080)
   │
   ▼
gateway:8080  (Nginx + ModSecurity v3 + OWASP CRS 4.31.0, limit_req 120r/m + burst=45 nodelay)
   ├── "/"        ──▶ frontend:80     (React 19 + Vite + Tailwind CSS SPA)
   ├── "/api/"    ──▶ backend:8000    (FastAPI + Behavioral Risk Engine)
   ├── "/internal/" ─▶ 404 (blocked externally)
   │
   └── writes /var/log/modsecurity/{audit.log, nginx_api_access.log, nginx_site_access.log, nginx_error.log}
          │
          ▼ (shared volume)
       log-adapter ── durable spool ── POST http://backend:8000/internal/events (X-Gateway-Key)
                         │
                         ▼
                      db:5432 (PostgreSQL 16)
```

## 2. Dual-Layer Defense Responsibilities
1. **Edge Security Gateway (SV3)**:
   - Terminates public requests on `:8080`.
   - Enforces OWASP Core Rule Set v4.31.0 (SQLi `942xxx`, XSS `941xxx`) via ModSecurity v3.
   - Applies coarse IP rate limiting (`120r/m` with `burst=45 nodelay`) so legitimate parallel UI loads and 40-req/10s bot scoring demos reach the backend without premature 429 truncation.
   - `log-adapter` tails ModSecurity JSON audit logs and API access logs, forwarding WAF/rate-limit events and detection-only bot-risk signals to `POST /internal/events`.
   - Access-log bot scoring uses a rolling 10-second IP window. It scores request volume, path variety, repeated paths, error ratio, and weak User-Agent signals; it reports detections but does not block traffic.
   - Nginx applies security headers, rejects TRACE with 405, caps request bodies at 10 MB, and protects `/metrics/nginx` with the configured allow/deny ranges. The image health endpoint `/healthz` remains available.
   - Public TLS is enabled by the production Compose override when certificate files are supplied; the development stack remains HTTP.
2. **Backend & Risk Engine (SV2)**:
   - Stateless HS256 JWT carrying `sub` (user ID), `sid` (session ID), and `exp`; every authenticated request checks `sessions.revoked` and `blocked_entities` in PostgreSQL.
   - Enforces per-user/IP dynamic `rate_limit_per_minute`, login brute-force protection (`AUTH-108`), and behavioral bot scoring (`BOT-042`, `0–100`) on `POST /api/registrations`. Rolling windows and challenge grants are stored in PostgreSQL and shared across backend processes.
   - Persists policy thresholds in `security_settings` (`GET/PUT /api/admin/settings`).
   - Schema changes are versioned in Alembic migrations; SQLAlchemy models define the runtime schema.
3. **Frontend (SV1)**:
   - Unified SPA with **Stone & Pine** (light) and **Obsidian & Lime** (dark) themes, Student Course Portal + Security Center, Admin SOC Dashboard, Forensic Event Drawer, and Live Attack Simulator.
   - Course registration uses a per-course FIFO waitlist for authenticated students. The backend serializes enrollment changes by locking the course row, returns HTTP `202` with a queue position, and promotes the oldest queued student when a seat opens. Students can see and cancel their queue entries.
