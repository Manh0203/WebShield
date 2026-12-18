import base64
import socket
from ipaddress import ip_address
import hashlib
import hmac
import json
import re
from datetime import datetime, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.connection import get_db
from app.models import BlockedEntity, LoginSession, User

hasher = PasswordHasher()
bearer = HTTPBearer(auto_error=False, bearerFormat="JWT", description="Dán giá trị access_token từ POST /api/auth/login. Swagger tự thêm tiền tố Bearer.")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def hash_password(raw_password: str) -> str:
    return hasher.hash(raw_password)


def verify_password(password_hash: str, raw_password: str) -> bool:
    try:
        return hasher.verify(password_hash, raw_password)
    except (VerifyMismatchError, Exception):
        return False


def issue_token(user_id: int, session_id: int, expires: datetime) -> str:
    header = _b64url(b'{"alg":"HS256","typ":"JWT"}')
    payload = _b64url(
        json.dumps(
            {"sub": user_id, "sid": session_id, "exp": int(expires.timestamp())},
            separators=(",", ":"),
        ).encode()
    )
    signature = _b64url(
        hmac.new(
            settings.SECRET_KEY.encode(),
            f"{header}.{payload}".encode(),
            hashlib.sha256,
        ).digest()
    )
    return f"{header}.{payload}.{signature}"


def decode_token(token: str) -> dict:
    header, payload, signature = token.split(".")
    expected = _b64url(
        hmac.new(
            settings.SECRET_KEY.encode(),
            f"{header}.{payload}".encode(),
            hashlib.sha256,
        ).digest()
    )
    if not hmac.compare_digest(signature, expected):
        raise ValueError("Invalid token signature")
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    if int(claims.get("exp", 0)) <= int(datetime.now(timezone.utc).timestamp()):
        raise ValueError("Token expired")
    return claims


def get_client_ip(request: Request) -> str:
    """Only accept the IP overwritten by the configured gateway peer."""
    peer = request.client.host if request.client else "unknown"
    host = settings.TRUSTED_GATEWAY_HOST
    if host and request.headers.get("x-real-ip"):
        try:
            peers = {row[4][0] for row in socket.getaddrinfo(host, None)}
            if peer in peers:
                return str(ip_address(request.headers["x-real-ip"].strip()))
        except (OSError, ValueError):
            pass
    return peer[:45]


def parse_user_agent(ua: str) -> tuple[str, str]:
    """Extract readable browser and OS labels from a User-Agent string."""
    ua_l = (ua or "").lower()
    if not ua:
        return "Unknown", "Unknown"

    if "sqlmap" in ua_l:
        browser = "sqlmap"
    elif "python-urllib" in ua_l:
        m = re.search(r"python-urllib/[\d.]+", ua, re.I)
        browser = m.group(0) if m else "Python-urllib"
    elif "python-requests" in ua_l:
        browser = "python-requests"
    elif "curl" in ua_l:
        browser = "curl"
    elif "edg/" in ua_l:
        m = re.search(r"Edg/(\d+)", ua)
        browser = f"Edge {m.group(1)}" if m else "Edge"
    elif "chrome/" in ua_l and "chromium" not in ua_l:
        m = re.search(r"Chrome/(\d+)", ua)
        browser = f"Chrome {m.group(1)}" if m else "Chrome"
    elif "firefox/" in ua_l:
        m = re.search(r"Firefox/(\d+)", ua)
        browser = f"Firefox {m.group(1)}" if m else "Firefox"
    elif "safari/" in ua_l and "version/" in ua_l:
        m = re.search(r"Version/([\d.]+)", ua)
        browser = f"Safari {m.group(1)}" if m else "Safari"
    else:
        browser = ua[:32]

    if "windows nt 10.0" in ua_l:
        os_name = "Windows 11"
    elif "windows" in ua_l:
        os_name = "Windows"
    elif "iphone" in ua_l or "ipad" in ua_l or "cpu os" in ua_l or "ios" in ua_l:
        os_name = "iOS"
    elif "android" in ua_l:
        os_name = "Android"
    elif "mac os x" in ua_l or "macintosh" in ua_l:
        os_name = "macOS"
    elif "linux" in ua_l:
        os_name = "Linux"
    else:
        os_name = "Unknown"

    return browser[:100], os_name[:100]


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_auth_context(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> tuple[User, LoginSession, str]:
    """Validate Bearer JWT, confirm active non-revoked session, and enforce active blocks."""
    try:
        if credentials is None:
            raise ValueError("Invalid scheme")
        claims = decode_token(credentials.credentials)
        session = db.get(LoginSession, claims["sid"])
        user = db.get(User, claims["sub"])
        now = datetime.now(timezone.utc)
        if (
            not session
            or session.user_id != claims['sub']
            or session.revoked
            or _ensure_utc(session.expires_at) <= now
            or not user
            or not user.is_active
        ):
            raise ValueError("Inactive or revoked session")
    except Exception:
        raise HTTPException(
            status_code=401,
            detail={"error": "UNAUTHORIZED", "message": "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."},
        )

    client_ip = get_client_ip(request)
    now = datetime.now(timezone.utc)
    active_block = db.scalar(
        select(BlockedEntity).where(
            and_(
                BlockedEntity.expires_at > now,
                or_(
                    and_(BlockedEntity.target_type == "ip", BlockedEntity.target == client_ip),
                    and_(BlockedEntity.target_type == "user", BlockedEntity.target == user.username),
                ),
            )
        )
    )
    if active_block:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "BLOCKED",
                "message": f"Truy cập bị chặn ({active_block.target_type}: {active_block.target}) — {active_block.reason}",
            },
        )

    session.last_active = now
    db.commit()
    return user, session, client_ip


def get_current_user(ctx: tuple[User, LoginSession, str] = Depends(get_auth_context)) -> User:
    return ctx[0]


def require_student(user: User = Depends(get_current_user)) -> User:
    if user.role != "student":
        raise HTTPException(
            status_code=403,
            detail={"error": "FORBIDDEN", "message": "Chỉ tài khoản sinh viên mới có quyền truy cập."},
        )
    return user


def require_soc(user: User = Depends(get_current_user)) -> User:
    if user.role not in {"admin", "mod"}:
        raise HTTPException(403, detail={"error": "FORBIDDEN", "message": "Cần quyền quản trị hoặc điều hành SOC."})
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail={"error": "FORBIDDEN", "message": "Yêu cầu quyền Quản trị viên (admin)."},
        )
    return user
