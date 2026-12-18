import asyncio
import logging
from fastapi.exceptions import RequestValidationError
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import SQLAlchemyError

import app.models  # noqa: F401 - register all SQLAlchemy models
from app.api import accounts, admin, auth, courses, internal, me, permissions
from app.core.config import settings
from app.core.security import decode_token, get_client_ip, hash_password
from app.database.connection import SessionLocal, engine
from app.models.security_event import request_protocol
from app.models import Alert, LoginHistory, RiskActivity, RiskChallenge, SecurityEvent, User
from app.seed import seed
from app.services.risk_engine import lock_request


@asynccontextmanager
async def lifespan(app: FastAPI):
    await asyncio.to_thread(prune_expired_security_data)
    if settings.AUTO_SEED:
        with SessionLocal.begin() as db:
            user_count = db.scalar(select(func.count()).select_from(User)) or 0
            if user_count == 0:
                seed(db, hash_password)
    print("Database initialized successfully!")
    retention_task = asyncio.create_task(retention_worker())
    try:
        yield
    finally:
        retention_task.cancel()
        try:
            await retention_task
        except asyncio.CancelledError:
            pass
        engine.dispose()


def prune_expired_security_data() -> dict[str, int]:
    """Delete sensitive telemetry older than the configured retention window."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.SECURITY_EVENT_RETENTION_DAYS)
    counts: dict[str, int] = {}
    with SessionLocal.begin() as db:
        for model in (SecurityEvent, LoginHistory, Alert):
            result = db.execute(delete(model).where(model.time < cutoff))
            counts[model.__tablename__] = int(result.rowcount or 0)
        activity_result = db.execute(
            delete(RiskActivity).where(
                RiskActivity.occurred_at < datetime.now(timezone.utc) - timedelta(days=1)
            )
        )
        challenge_result = db.execute(
            delete(RiskChallenge).where(RiskChallenge.expires_at < datetime.now(timezone.utc))
        )
        counts[RiskActivity.__tablename__] = int(activity_result.rowcount or 0)
        counts[RiskChallenge.__tablename__] = int(challenge_result.rowcount or 0)
    if any(counts.values()):
        print(f"[retention] deleted expired security records: {counts}")
    return counts


async def retention_worker() -> None:
    while True:
        await asyncio.sleep(24 * 60 * 60)
        await asyncio.to_thread(prune_expired_security_data)


app = FastAPI(
    title="WebShield AI",
    description="Hệ thống bảo vệ cổng đăng ký học phần (v0.3)",
    version="0.3.0",
    docs_url="/api/docs" if settings.ENABLE_DOCS else None,
    openapi_url="/api/openapi.json" if settings.ENABLE_DOCS else None,
    redoc_url=None,
    swagger_ui_oauth2_redirect_url=None,
    lifespan=lifespan,
)


@app.exception_handler(RequestValidationError)
async def invalid_data(_: Request, exc: RequestValidationError):
    return JSONResponse(status_code=400, content={
        "error": "BAD_REQUEST", "message": "Dữ liệu không hợp lệ."
    })


@app.exception_handler(HTTPException)
async def api_http_exception_handler(_: Request, exc: HTTPException):
    if isinstance(exc.detail, dict) and "error" in exc.detail:
        return JSONResponse(status_code=exc.status_code, content=exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": "HTTP_ERROR", "message": str(exc.detail)},
    )


@app.middleware("http")
async def audit_allowed_api_requests(request: Request, call_next):
    path = request.url.path
    protocol = request.headers.get("x-client-protocol", "HTTP/" + request.scope["http_version"])[:20]
    token = request_protocol.set(protocol if path.startswith("/api/") else None)
    try:
        response = await call_next(request)
    finally:
        request_protocol.reset(token)
    # Count successful public API requests. Risk handlers use the request ID and take
    # precedence so one request is not counted as both allowed and suspicious/blocked.
    if (
        response.status_code < 400
        and path.startswith("/api/")
        and not path.startswith("/api/admin")
        and path not in ("/api/health", "/api/docs", "/api/openapi.json")
    ):
        request_id = request.headers.get("x-request-id")
        username = None
        auth_hdr = request.headers.get("authorization", "")
        if auth_hdr.lower().startswith("bearer "):
            try:
                claims = decode_token(auth_hdr.split(" ", 1)[1])
                with SessionLocal() as db:
                    u = db.get(User, claims.get("sub"))
                    username = u.username if u else None
            except Exception:
                username = None
        try:
            with SessionLocal() as db:
                lock_request(db, request_id)
                exists = (
                    db.scalar(
                        select(SecurityEvent.id).where(
                            SecurityEvent.request_id == request_id
                        ).limit(1)
                    )
                    if request_id else None
                )
                if exists is None:
                    db.add(
                        SecurityEvent(
                            time=datetime.now(timezone.utc),
                            ip=get_client_ip(request),
                            username=username,
                            type="other",
                            method=request.method,
                            protocol=protocol,
                            user_agent=request.headers.get("user-agent", "")[:512],
                            path=path[:2048],
                            status=response.status_code,
                            risk_score=0,
                            severity="low",
                            action="allowed",
                            source="backend",
                            rule_id="API-REQUEST",
                            request_id=request_id,
                            reasons=[],
                        )
                    )
                    db.commit()
        except Exception:
            logging.getLogger(__name__).exception("Failed to record API request")
    return response


@app.get("/api/health", tags=["System"])
def health_check():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "ok"}
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail={"error": "SERVICE_UNAVAILABLE", "message": "Database connection failed"},
        )


app.include_router(auth.router)
app.include_router(courses.router)
app.include_router(me.router)
app.include_router(admin.router)
app.include_router(accounts.router)
app.include_router(permissions.router)
app.include_router(internal.router)
