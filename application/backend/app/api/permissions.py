"""Only administrators may create users, assign roles or reset staff passwords."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.accounts import ResetPassword, details, record, revoke
from app.core.security import hash_password, require_admin, verify_password
from app.database.connection import get_db
from app.models import User

router = APIRouter(prefix="/api/admin/users", tags=["Phân quyền"])
Role = Literal["student", "mod", "admin"]


class CreateUser(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    full_name: str = Field(min_length=2, max_length=100)
    role: Role
    password: SecretStr = Field(min_length=8, max_length=128)


class AssignRole(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Role
    new_password: SecretStr | None = Field(None, min_length=8, max_length=128)


def summary(user):
    return {**details(user), "role": user.role}


def other_user(db, uid, actor):
    if uid == actor.id:
        raise HTTPException(400, "Không tự đổi quyền. Để đổi mật khẩu, dùng mục Mật khẩu của tôi.")
    # Lock both rows in a stable order so concurrent admins cannot demote each other.
    rows = db.scalars(select(User).where(User.id.in_([actor.id, uid])).order_by(User.id)
                      .with_for_update().execution_options(populate_existing=True))
    by_id = {u.id: u for u in rows}
    if actor.id not in by_id or actor.role != "admin" or not actor.is_active:
        raise HTTPException(403, "Bạn không còn quyền quản trị.")
    target = by_id.get(uid)
    if not target:
        raise HTTPException(404, "Không tìm thấy tài khoản.")
    return target


@router.get("")
def list_users(q: str = "", admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    query = select(User)
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(User.username.ilike(pattern) | User.full_name.ilike(pattern))
    rows = db.scalars(query.order_by(User.role, User.username).limit(100))
    return {"items": [summary(u) for u in rows]}


@router.post("", status_code=201)
def create_user(body: CreateUser, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    username = body.username.lower()
    if len(body.full_name.strip()) < 2:
        raise HTTPException(400, "Nhập họ tên có ít nhất hai ký tự.")
    if username == "admin" or db.scalar(select(User.id).where(func.lower(User.username) == username)):
        raise HTTPException(409, "Tên đăng nhập đã được sử dụng.")
    user = User(username=username, full_name=body.full_name.strip(), role=body.role,
                password_hash=hash_password(body.password.get_secret_value()))
    db.add(user)
    record(db, request, admin, user, f"Tạo tài khoản {body.role}", status=201)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Tên đăng nhập đã được sử dụng.")
    return summary(user)


@router.patch("/{uid}/role")
def assign_role(uid: int, body: AssignRole, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    user = other_user(db, uid, admin)
    old = user.role
    if old == body.role:
        raise HTTPException(400, "Tài khoản đã có quyền này.")
    if not user.is_active:
        raise HTTPException(409, "Mở khóa tài khoản trước khi đổi quyền.")
    if body.role == "admin" or (body.role == "mod" and old == "student"):
        if not body.new_password:
            raise HTTPException(400, "Cần đặt mật khẩu mới khi nâng quyền.")
        password = body.new_password.get_secret_value()
        if verify_password(user.password_hash, password):
            raise HTTPException(400, "Mật khẩu mới phải khác mật khẩu cũ.")
        user.password_hash = hash_password(password)
    elif body.new_password is not None:
        raise HTTPException(400, "Dùng chức năng đặt lại mật khẩu.")
    user.role = body.role
    revoke(db, uid)
    record(db, request, admin, user, f"Đổi quyền {old} → {user.role}")
    db.commit()
    return summary(user)


@router.post("/{uid}/password")
def reset_password(uid: int, body: ResetPassword, request: Request,
                   admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = other_user(db, uid, admin)
    user.password_hash = hash_password(body.new_password.get_secret_value())
    revoke(db, uid)
    record(db, request, admin, user, "Đặt lại mật khẩu và thu hồi mọi phiên")
    db.commit()
    return {"message": "ok"}
