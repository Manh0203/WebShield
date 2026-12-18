from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.courses import remove_registration
from app.core.security import get_current_user, get_client_ip, hash_password, verify_password, require_soc, require_student
from app.database.connection import get_db
from app.models import BlockedEntity, RiskActivity, Course, LoginSession, Registration, SecurityEvent, User

router = APIRouter(prefix="/api", tags=["Tài khoản"])


class Profile(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    full_name: str = Field(min_length=2, max_length=100)
    email: str | None = Field(None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ResetPassword(BaseModel):
    model_config = {"extra": "forbid"}
    new_password: SecretStr = Field(min_length=8, max_length=128)


class ChangePassword(ResetPassword):
    current_password: SecretStr


class RenameAccount(BaseModel):
    model_config = {"extra": "forbid"}
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")


class AccountState(BaseModel):
    model_config = {"extra": "forbid"}
    is_active: bool


def details(user):
    return dict(id=user.id, username=user.username, full_name=user.full_name,
                email=user.email, is_active=user.is_active)


def student(db, uid):
    user = db.scalar(select(User).where(User.id == uid, User.role == "student")
                     .with_for_update().execution_options(populate_existing=True))
    if not user:
        raise HTTPException(404, "Không tìm thấy sinh viên")
    return user


def revoke(db, uid):
    db.execute(update(LoginSession).where(LoginSession.user_id == uid,
               LoginSession.revoked.is_(False)).values(revoked=True))


def record(db, request, actor, target, message, status=200):
    db.add(SecurityEvent(
        ip=get_client_ip(request), username=target.username, type="other",
        method=request.method, path=request.url.path, status=status, action="allowed",
        severity="low", risk_score=0, source="backend", rule_id="ACCOUNT",
        protocol=request.headers.get("x-client-protocol", "HTTP/" + request.scope["http_version"])[:20],
        request_id=request.headers.get("x-request-id", "")[:128] or None,
        rule_msg=f"{actor.username} · {message} · {target.username}",
        recommendation="Đối chiếu với yêu cầu quản lý tài khoản.",
    ))


@router.get("/me/profile")
def profile(user: User = Depends(require_student)):
    return details(user)


@router.patch("/me/profile")
def save_profile(body: Profile, user: User = Depends(require_student), db: Session = Depends(get_db)):
    user.full_name, user.email = body.full_name, body.email
    db.commit()
    return details(user)


@router.post("/me/password")
def change_password(body: ChangePassword, request: Request, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    target = db.scalar(select(User).where(User.id == user.id).with_for_update()
                       .execution_options(populate_existing=True))
    if not target or target.role not in {"admin", "student"}:
        raise HTTPException(403, "Vui lòng liên hệ Admin để đổi mật khẩu Mod.")
    if not verify_password(target.password_hash, body.current_password.get_secret_value()):
        raise HTTPException(400, "Mật khẩu hiện tại không đúng")
    if body.current_password == body.new_password:
        raise HTTPException(400, "Hãy chọn mật khẩu khác mật khẩu hiện tại")
    target.password_hash = hash_password(body.new_password.get_secret_value())
    revoke(db, user.id)
    record(db, request, user, target, "Đổi mật khẩu và thu hồi mọi phiên")
    db.commit()
    return {"message": "ok"}


@router.get("/admin/students")
def students(q: str = "", admin: User = Depends(require_soc), db: Session = Depends(get_db)):
    query = select(User).where(User.role == "student")
    if q.strip():
        query = query.where(User.username.ilike(f"%{q.strip()}%") | User.full_name.ilike(f"%{q.strip()}%"))
    return {"items": [details(u) for u in db.scalars(query.order_by(User.username).limit(100))]}


@router.get("/admin/students/{uid}")
def inspect_student(uid: int, admin: User = Depends(require_soc), db: Session = Depends(get_db)):
    user = student(db, uid)
    rows = db.execute(select(Registration.id, Course.code, Course.name)
                      .join(Course, Course.id == Registration.course_id).where(Registration.user_id == uid))
    return {**details(user), "registrations": [dict(r._mapping) for r in rows]}


@router.delete("/admin/students/{uid}/sessions")
def end_sessions(uid: int, request: Request, admin: User = Depends(require_soc), db: Session = Depends(get_db)):
    user = student(db, uid)
    revoke(db, uid)
    record(db, request, admin, user, "Thu hồi mọi phiên")
    db.commit()
    return {"message": "ok"}


@router.post("/admin/students/{uid}/password")
def reset_password(uid: int, body: ResetPassword, request: Request,
                   admin: User = Depends(require_soc), db: Session = Depends(get_db)):
    user = student(db, uid)
    user.password_hash = hash_password(body.new_password.get_secret_value())
    revoke(db, uid)
    record(db, request, admin, user, "Đặt lại mật khẩu và thu hồi mọi phiên")
    db.commit()
    return {"message": "ok"}


@router.put("/admin/students/{uid}/username")
def rename_account(uid: int, body: RenameAccount, request: Request, admin: User = Depends(require_soc),
                   db: Session = Depends(get_db)):
    user = student(db, uid)
    old, new = user.username, body.username.lower()
    if new == old:
        return details(user)
    if new == "admin" or db.scalar(select(User.id).where(User.username == new)):
        raise HTTPException(409, "Tên đăng nhập đã được sử dụng")
    try:
        user.username = new
        db.execute(update(BlockedEntity).where(BlockedEntity.target_type == "user",
                   BlockedEntity.target == old).values(target=new))
        db.execute(update(RiskActivity).where(RiskActivity.subject_key == f"user:{old}")
                   .values(subject_key=f"user:{new}"))
        revoke(db, uid)
        record(db, request, admin, user, f"Đổi tên đăng nhập từ {old} và thu hồi mọi phiên")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Tên đăng nhập đã được sử dụng")
    return details(user)


@router.patch("/admin/students/{uid}")
def set_active(uid: int, body: AccountState, request: Request, admin: User = Depends(require_soc),
               db: Session = Depends(get_db)):
    user = student(db, uid)
    user.is_active = body.is_active
    if not user.is_active:
        revoke(db, uid)
    record(db, request, admin, user, "Mở khóa tài khoản" if user.is_active else "Khóa tài khoản")
    db.commit()
    return details(user)


@router.delete("/admin/students/{uid}/registrations/{rid}")
def remove_from_course(uid: int, rid: int, request: Request, admin: User = Depends(require_soc),
                       db: Session = Depends(get_db)):
    user = student(db, uid)
    code = db.scalar(select(Course.code).join(Registration).where(
        Registration.id == rid, Registration.user_id == uid))
    if not code:
        raise HTTPException(404, "Không tìm thấy đăng ký của sinh viên")
    record(db, request, admin, user, f"Loại khỏi lớp {code} (đăng ký {rid})")
    return remove_registration(db, rid, uid)
