from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import and_, select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import (
    get_auth_context,
    get_client_ip,
    get_current_user,
    hash_password,
    issue_token,
    parse_user_agent,
    verify_password,
)
from app.database.connection import get_db
from app.models import Alert, LoginHistory, LoginSession, User
from app.schemas.api import ChallengeVerifyRequest, LoginRequest, StudentSignupRequest
from app.services.risk_engine import (
    clear_user_bot_window,
    find_active_block,
    record_failed_login_attempt,
)

router = APIRouter(prefix="/api", tags=["Auth"])


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


@router.post("/auth/register", status_code=201)
def register_student(body: StudentSignupRequest, request: Request, db: Session = Depends(get_db)):
    """Public signup creates student accounts only; roles cannot be selected by clients."""
    username = body.username.strip().lower()
    exists = db.scalar(select(User.id).where(func.lower(User.username) == username))
    if username == "admin" or exists:
        raise HTTPException(status_code=409, detail={"error": "CONFLICT", "message": "Tên đăng nhập đã được sử dụng."})

    user = User(username=username, full_name=body.full_name.strip(), role="student", password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.flush()
        now = datetime.now(timezone.utc)
        expires = now + timedelta(minutes=60)
        ip = get_client_ip(request)
        ua = request.headers.get("user-agent", "")[:512]
        browser, os_name = parse_user_agent(ua)
        session = LoginSession(user_id=user.id, ip=ip, browser=browser, os=os_name, user_agent=ua, created_at=now, last_active=now, expires_at=expires, revoked=False)
        db.add(session)
        db.add(LoginHistory(user_id=user.id, username=username, ip=ip, browser=browser, os=os_name, user_agent=ua, success=True, is_new_device=True, time=now))
        db.commit()
        db.refresh(user)
        db.refresh(session)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail={"error": "CONFLICT", "message": "Tên đăng nhập đã được sử dụng."})

    return {
        "access_token": issue_token(user.id, session.id, expires),
        "token_type": "bearer",
        "expires_in": 3600,
        "session_id": session.id,
        "user": {"id": user.id, "username": user.username, "full_name": user.full_name, "role": user.role},
    }


@router.post("/auth/login")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = get_client_ip(request)
    ua = request.headers.get("user-agent", "")[:512]
    browser, os_name = parse_user_agent(ua)
    username = body.username.strip()

    block = find_active_block(db, client_ip, username)
    if block:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "BLOCKED",
                "message": f"Truy cập bị chặn ({block.target_type}: {block.target}) — {block.reason}",
            },
        )

    user = db.scalar(select(User).where(User.username == username).with_for_update())
    valid = bool(user and user.is_active and verify_password(user.password_hash, body.password))

    is_new_device = False
    if user:
        seen_device = db.scalar(
            select(LoginHistory.id).where(
                and_(
                    LoginHistory.user_id == user.id,
                    LoginHistory.success.is_(True),
                    LoginHistory.browser == browser,
                    LoginHistory.os == os_name,
                )
            )
        )
        is_new_device = seen_device is None
    else:
        is_new_device = True

    now = datetime.now(timezone.utc)
    db.add(
        LoginHistory(
            user_id=user.id if user else None,
            username=username,
            ip=client_ip,
            browser=browser,
            os=os_name,
            user_agent=ua,
            success=valid,
            is_new_device=is_new_device,
            time=now,
        )
    )
    if not valid:
        db.commit()
        record_failed_login_attempt(
            db, username, client_ip, ua, user,
            request_id=request.headers.get("x-request-id"),
        )
        raise HTTPException(
            status_code=401,
            detail={"error": "UNAUTHORIZED", "message": "Sai tên đăng nhập hoặc mật khẩu."},
        )

    expires = now + timedelta(minutes=60)
    session = LoginSession(
        user_id=user.id,
        ip=client_ip,
        browser=browser,
        os=os_name,
        user_agent=ua,
        created_at=now,
        last_active=now,
        expires_at=expires,
        revoked=False,
    )
    db.add(session)

    if is_new_device:
        db.add(
            Alert(
                user_id=user.id,
                time=now,
                severity="medium",
                title="Đăng nhập từ thiết bị mới",
                detail=f"Tài khoản {user.username} được truy cập từ {browser} trên {os_name} (IP {client_ip}).",
                recommendation="Nếu đây không phải bạn, hãy thu hồi phiên trong mục Student Security Center.",
                is_read=False,
            )
        )

    db.commit()
    db.refresh(session)

    return {
        "access_token": issue_token(user.id, session.id, expires),
        "token_type": "bearer",
        "expires_in": 3600,
        "session_id": session.id,
        "user": {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role": user.role,
        },
    }


@router.post("/auth/logout")
def logout(
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    _, session, _ = ctx
    session.revoked = True
    db.commit()
    return {"message": "ok"}


@router.get("/auth/me")
def me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role": user.role,
    }


@router.post("/challenge/verify")
def verify_challenge(
    body: ChallengeVerifyRequest,
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    """Verify simulated CAPTCHA selection and clear short-term bot burst window."""
    user, session, client_ip = ctx
    if sorted(body.selected_ids) != [1, 4]:
        raise HTTPException(
            status_code=400,
            detail={"error": "BAD_REQUEST", "message": "Xác minh CAPTCHA không chính xác. Vui lòng chọn lại."},
        )
    clear_user_bot_window(db, user.username, client_ip, session.id)
    return {"message": "ok", "verified": True}
