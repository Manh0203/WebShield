from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.accounts import record
from app.api.courses import remove_registration, serialize_course
from app.core.security import get_client_ip, require_admin, require_soc
from app.database.connection import get_db
from app.models import BlockedEntity, Course, Registration, SecurityEvent, User
from app.schemas.api import BlockCreateRequest, CourseCreateRequest, SettingsUpdateRequest
from app.services.risk_engine import create_block, get_or_create_settings

router = APIRouter(prefix="/api/admin", tags=["Admin SOC"])

SUSPICIOUS_ACTIONS = {"detected", "delayed", "challenged"}


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _range_delta(range_val: str) -> timedelta:
    if range_val == "1h":
        return timedelta(hours=1)
    if range_val == "7d":
        return timedelta(days=7)
    return timedelta(hours=24)


def _serialize_event(ev: SecurityEvent, include_detail: bool = False) -> dict:
    data = {
        "id": ev.id,
        "time": _iso(ev.time),
        "ip": ev.ip,
        "username": ev.username,
        "type": ev.type,
        "method": ev.method,
        "path": ev.path,
        "risk_score": ev.risk_score,
        "severity": ev.severity,
        "action": ev.action,
        "source": ev.source,
        "rule_id": ev.rule_id,
        "rule_msg": ev.rule_msg,
    }
    if include_detail:
        data.update(protocol=ev.protocol, status=ev.status, request_id=ev.request_id,
                    user_agent=ev.user_agent)
        data["reasons"] = ev.reasons or []
        data["recommendation"] = ev.recommendation or "Tiếp tục theo dõi hoặc thêm IP vào Blocklist nếu tái diễn."
    return data


@router.get("/stats")
def get_admin_stats(
    range: str = Query(default="24h", pattern="^(1h|24h|7d)$"),
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - _range_delta(range)
    rows = db.scalars(select(SecurityEvent).where(SecurityEvent.time >= since)).all()

    allowed = sum(1 for r in rows if r.action == "allowed")
    suspicious = sum(1 for r in rows if r.action in SUSPICIOUS_ACTIONS)
    blocked = sum(1 for r in rows if r.action == "blocked")
    total_requests = allowed + suspicious + blocked

    by_type = {"sqli": 0, "xss": 0, "brute_force": 0, "bot": 0, "other": 0}
    for r in rows:
        if r.action == "allowed" and r.risk_score == 0:
            continue
        if r.type in by_type:
            by_type[r.type] += 1
        else:
            by_type["other"] += 1

    return {
        "range": range,
        "total_requests": total_requests,
        "allowed": allowed,
        "suspicious": suspicious,
        "blocked": blocked,
        "by_type": by_type,
    }


@router.get("/stats/timeseries")
def get_admin_timeseries(
    range_val: str = Query(default="24h", alias="range", pattern="^(1h|24h|7d)$"),
    interval: str = Query(default="1h", pattern="^(1m|5m|1h)$"),
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    delta = _range_delta(range_val)
    since = now - delta

    if range_val == "1h":
        bucket_delta = timedelta(minutes=10) if interval != "1m" else timedelta(minutes=5)
        buckets = 6 if bucket_delta == timedelta(minutes=10) else 12
    elif range_val == "7d":
        bucket_delta = timedelta(days=1)
        buckets = 7
    else:
        bucket_delta = timedelta(hours=4) if interval == "1h" else timedelta(hours=2)
        buckets = 6 if bucket_delta == timedelta(hours=4) else 12

    rows = db.scalars(select(SecurityEvent).where(SecurityEvent.time >= since)).all()
    start_ts = now - bucket_delta * buckets

    points = []
    for idx in range(buckets):
        b_start = start_ts + bucket_delta * idx
        b_end = b_start + bucket_delta
        allowed = 0
        suspicious = 0
        blocked = 0
        for r in rows:
            t = _ensure_utc(r.time)
            if b_start <= t < b_end:
                if r.action == "allowed":
                    allowed += 1
                elif r.action in SUSPICIOUS_ACTIONS:
                    suspicious += 1
                elif r.action == "blocked":
                    blocked += 1
        points.append(
            {
                "time": _iso(b_start),
                "allowed": allowed,
                "suspicious": suspicious,
                "blocked": blocked,
            }
        )

    return {"points": points}


@router.get("/stats/top-ips")
def get_top_ips(
    limit: int = Query(default=10, ge=1, le=50),
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    rows = db.execute(
        select(
            SecurityEvent.ip,
            func.count(SecurityEvent.id).label("events"),
            func.max(SecurityEvent.risk_score).label("max_risk"),
        )
        .where(or_(SecurityEvent.action != "allowed", SecurityEvent.risk_score > 0))
        .group_by(SecurityEvent.ip)
        .order_by(func.count(SecurityEvent.id).desc(), func.max(SecurityEvent.risk_score).desc())
        .limit(limit)
    ).all()

    active_ips = set(
        db.scalars(
            select(BlockedEntity.target).where(
                and_(
                    BlockedEntity.target_type == "ip",
                    BlockedEntity.expires_at > now,
                )
            )
        ).all()
    )

    return {
        "items": [
            {
                "ip": ip,
                "events": int(events_count),
                "max_risk": int(max_risk or 0),
                "blocked": ip in active_ips,
            }
            for ip, events_count, max_risk in rows
        ]
    }


@router.get("/events")
def list_events(
    type: str | None = Query(default=None),
    ip: str | None = Query(default=None),
    min_risk: int | None = Query(default=None, ge=0, le=100),
    action: str | None = Query(default=None),
    from_dt: datetime | None = Query(default=None, alias="from"),
    to_dt: datetime | None = Query(default=None, alias="to"),
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    filters = []
    if type:
        filters.append(SecurityEvent.type == type)
    if ip:
        filters.append(SecurityEvent.ip == ip)
    if min_risk is not None:
        filters.append(SecurityEvent.risk_score >= min_risk)
    if action:
        filters.append(SecurityEvent.action == action)
    if from_dt:
        filters.append(SecurityEvent.time >= from_dt)
    if to_dt:
        filters.append(SecurityEvent.time <= to_dt)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        filters.append(
            or_(
                SecurityEvent.ip.ilike(pat),
                SecurityEvent.username.ilike(pat),
                SecurityEvent.path.ilike(pat),
                SecurityEvent.rule_msg.ilike(pat),
                SecurityEvent.rule_id.ilike(pat),
                SecurityEvent.request_id.ilike(pat),
            )
        )

    stmt = select(SecurityEvent)
    count_stmt = select(func.count()).select_from(SecurityEvent)
    if filters:
        stmt = stmt.where(and_(*filters))
        count_stmt = count_stmt.where(and_(*filters))

    total = db.scalar(count_stmt) or 0
    items = db.scalars(
        stmt.order_by(SecurityEvent.time.desc(), SecurityEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [_serialize_event(ev, include_detail=True) for ev in items],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/events/{event_id}")
def get_event_detail(
    event_id: int,
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    ev = db.get(SecurityEvent, event_id)
    if not ev:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy sự kiện bảo mật."},
        )
    return _serialize_event(ev, include_detail=True)


@router.get("/blocked")
def list_blocked(
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    items = db.scalars(
        select(BlockedEntity)
        .where(BlockedEntity.expires_at > now)
        .order_by(BlockedEntity.created_at.desc())
    ).all()

    return {
        "items": [
            {
                "id": b.id,
                "target_type": b.target_type,
                "target": b.target,
                "reason": b.reason,
                "created_at": _iso(b.created_at),
                "expires_at": _iso(b.expires_at),
                "created_by": b.created_by,
            }
            for b in items
        ]
    }


@router.post("/blocked", status_code=201)
def add_blocked(
    body: BlockCreateRequest,
    request: Request,
    admin: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    target = body.target.strip()
    if (body.target_type == "user" and target == admin.username) or (
        body.target_type == "ip" and target == get_client_ip(request)
    ):
        raise HTTPException(400, detail={"error": "BAD_REQUEST", "message": "Không thể tự chặn."})
    if not target or not body.reason.strip():
        raise HTTPException(400, detail={"error": "BAD_REQUEST", "message": "Thiếu mục tiêu hoặc lý do."})
    entity = create_block(
        db=db,
        target_type=body.target_type,
        target=body.target.strip(),
        reason=body.reason.strip(),
        duration_minutes=body.duration_minutes,
        created_by=admin.username,
    )
    return {
        "id": entity.id,
        "target_type": entity.target_type,
        "target": entity.target,
        "reason": entity.reason,
        "created_at": _iso(entity.created_at),
        "expires_at": _iso(entity.expires_at),
        "created_by": entity.created_by,
    }


@router.delete("/blocked/{block_id}")
def remove_blocked(
    block_id: int,
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    entity = db.get(BlockedEntity, block_id)
    if not entity:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy quy tắc chặn."},
        )
    db.delete(entity)
    db.commit()
    return {"message": "ok"}


@router.get("/settings")
def get_settings(
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    cfg = get_or_create_settings(db)
    return {
        "rate_limit_per_minute": cfg.rate_limit_per_minute,
        "risk_threshold_delay": cfg.risk_threshold_delay,
        "risk_threshold_challenge": cfg.risk_threshold_challenge,
        "risk_threshold_block": cfg.risk_threshold_block,
        "mode": cfg.mode,
    }


@router.put("/settings")
def update_settings(
    body: SettingsUpdateRequest,
    _: User = Depends(require_soc),
    db: Session = Depends(get_db),
):
    if not (body.risk_threshold_delay <= body.risk_threshold_challenge <= body.risk_threshold_block):
        raise HTTPException(
            status_code=400,
            detail={
                "error": "BAD_REQUEST",
                "message": "Các ngưỡng phải thỏa mãn: delay <= challenge <= block.",
            },
        )

    cfg = get_or_create_settings(db)
    cfg.rate_limit_per_minute = body.rate_limit_per_minute
    cfg.risk_threshold_delay = body.risk_threshold_delay
    cfg.risk_threshold_challenge = body.risk_threshold_challenge
    cfg.risk_threshold_block = body.risk_threshold_block
    cfg.mode = body.mode
    cfg.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cfg)

    return {
        "rate_limit_per_minute": cfg.rate_limit_per_minute,
        "risk_threshold_delay": cfg.risk_threshold_delay,
        "risk_threshold_challenge": cfg.risk_threshold_challenge,
        "risk_threshold_block": cfg.risk_threshold_block,
        "mode": cfg.mode,
    }



@router.post("/courses", status_code=201, dependencies=[Depends(require_admin)])
def create_course(payload: CourseCreateRequest, db: Session = Depends(get_db)):
    course = Course(**payload.model_dump(), registered=0)
    db.add(course)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if db.scalar(select(Course.id).where(Course.code == payload.code)) is None:
            raise
        raise HTTPException(
            status_code=409,
            detail={"error": "COURSE_CODE_EXISTS", "message": "Mã học phần đã tồn tại."},
        ) from error
    db.refresh(course)
    return serialize_course(course)



@router.get("/courses", dependencies=[Depends(require_admin)])
def list_courses(db: Session = Depends(get_db)):
    courses = db.scalars(select(Course).order_by(Course.id.desc()))
    return {"items": [serialize_course(course) for course in courses]}


@router.get("/courses/{course_id}", dependencies=[Depends(require_admin)])
def course_details(course_id: int, db: Session = Depends(get_db)):
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(404, "Không tìm thấy học phần.")
    rows = db.execute(
        select(Registration.id, Registration.user_id, User.username, User.full_name, Registration.registered_at)
        .join(User, User.id == Registration.user_id)
        .where(Registration.course_id == course_id)
        .order_by(Registration.registered_at, Registration.id)
    )
    return {
        "course": serialize_course(course),
        "registrations": [
            {**row._mapping, "registered_at": _iso(row.registered_at)} for row in rows
        ],
    }


@router.delete("/courses/{course_id}/registrations/{registration_id}")
def cancel_course_registration(
    course_id: int,
    registration_id: int,
    request: Request,
    student_id: int = Query(gt=0),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    enrollment = db.execute(
        select(User, Course.code)
        .join(Registration, Registration.user_id == User.id)
        .join(Course, Course.id == Registration.course_id)
        .where(
            Registration.id == registration_id,
            Registration.course_id == course_id,
            Registration.user_id == student_id,
        )
    ).one_or_none()
    if not enrollment:
        raise HTTPException(404, "Không tìm thấy đăng ký trong học phần này.")
    student, code = enrollment
    record(db, request, admin, student, f"Hủy đăng ký học phần {code} (đăng ký {registration_id})")
    return remove_registration(db, registration_id, student.id)
