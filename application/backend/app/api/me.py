from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.core.security import get_auth_context, require_student
from app.database.connection import get_db
from app.models import Alert, LoginHistory, LoginSession, SecurityEvent, User

router = APIRouter(prefix="/api/me", tags=["Student Security Center"])


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


@router.get("/login-history")
def my_login_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    total = (
        db.scalar(select(func.count()).select_from(LoginHistory).where(LoginHistory.user_id == user.id))
        or 0
    )
    items = db.scalars(
        select(LoginHistory)
        .where(LoginHistory.user_id == user.id)
        .order_by(LoginHistory.time.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [
            {
                "id": h.id,
                "time": _iso(h.time),
                "ip": h.ip,
                "browser": h.browser or "Unknown",
                "os": h.os or "Unknown",
                "success": h.success,
                "is_new_device": h.is_new_device,
            }
            for h in items
        ],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/sessions")
def my_sessions(
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    user, current_session, _ = ctx
    if user.role != "student":
        raise HTTPException(
            status_code=403,
            detail={"error": "FORBIDDEN", "message": "Chỉ tài khoản sinh viên mới có quyền truy cập."},
        )

    now = datetime.now(timezone.utc)
    sessions = db.scalars(
        select(LoginSession)
        .where(
            and_(
                LoginSession.user_id == user.id,
                LoginSession.revoked.is_(False),
                LoginSession.expires_at > now,
            )
        )
        .order_by(LoginSession.last_active.desc())
    ).all()

    return {
        "items": [
            {
                "id": s.id,
                "ip": s.ip,
                "browser": s.browser or "Unknown",
                "os": s.os or "Unknown",
                "created_at": _iso(s.created_at),
                "last_active": _iso(s.last_active),
                "is_current": s.id == current_session.id,
            }
            for s in sessions
        ]
    }


@router.delete("/sessions/{session_id}")
def revoke_my_session(
    session_id: int,
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    user, _, client_ip = ctx
    if user.role != "student":
        raise HTTPException(
            status_code=403,
            detail={"error": "FORBIDDEN", "message": "Chỉ tài khoản sinh viên mới có quyền truy cập."},
        )

    target = db.get(LoginSession, session_id)
    if not target or target.user_id != user.id:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy phiên đăng nhập."},
        )

    target.revoked = True
    db.add(
        SecurityEvent(
            time=datetime.now(timezone.utc),
            ip=target.ip or client_ip,
            username=user.username,
            type="other",
            method="DELETE",
            path=f"/api/me/sessions/{session_id}",
            status=200,
            risk_score=25,
            severity="low",
            action="allowed",
            source="backend",
            rule_id="SESSION_REVOKED",
            rule_msg=f"Sinh viên {user.username} chủ động thu hồi phiên #{session_id} ({target.browser or 'Unknown'})",
            reasons=[
                {
                    "rule": "user_initiated_revocation",
                    "points": 25,
                    "detail": "Thu hồi phiên làm việc từ Student Security Center",
                }
            ],
            recommendation="Phiên làm việc đã bị vô hiệu hóa ngay lập tức tại Backend.",
        )
    )
    db.commit()
    return {"message": "ok"}


@router.get("/alerts")
def my_alerts(
    unread: bool | None = Query(default=None),
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    stmt = select(Alert).where(Alert.user_id == user.id)
    if unread is True:
        stmt = stmt.where(Alert.is_read.is_(False))
    items = db.scalars(stmt.order_by(Alert.time.desc())).all()

    return {
        "items": [
            {
                "id": a.id,
                "time": _iso(a.time),
                "severity": a.severity,
                "title": a.title,
                "detail": a.detail,
                "recommendation": a.recommendation,
                "is_read": a.is_read,
            }
            for a in items
        ]
    }


@router.patch("/alerts/{alert_id}/read")
def mark_alert_read(
    alert_id: int,
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    alert = db.get(Alert, alert_id)
    if not alert or alert.user_id != user.id:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy cảnh báo."},
        )

    alert.is_read = True
    db.commit()
    return {"message": "ok"}
