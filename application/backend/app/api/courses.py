from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.security import get_auth_context, require_student
from app.database.connection import get_db
from app.models import Course, LoginSession, Registration, User, WaitlistEntry
from app.schemas.api import RegistrationCreateRequest
from app.services.risk_engine import check_dynamic_rate_limit, evaluate_registration_bot_risk

router = APIRouter(prefix="/api", tags=["Courses & Registrations"], dependencies=[Depends(require_student)])


def _serialize_course(c: Course) -> dict:
    return {
        "id": c.id,
        "code": c.code,
        "name": c.name,
        "credits": c.credits,
        "capacity": c.capacity,
        "registered": c.registered,
        "schedule": c.schedule,
    }


def _lock_course(db: Session, course_id: int) -> Course | None:
    return db.scalar(select(Course).where(Course.id == course_id).with_for_update())


def _waitlist_rows(db: Session, course_id: int) -> list[WaitlistEntry]:
    return db.scalars(
        select(WaitlistEntry)
        .where(WaitlistEntry.course_id == course_id)
        .order_by(WaitlistEntry.queued_at.asc(), WaitlistEntry.id.asc())
    ).all()


def _promote_waitlisted_students(db: Session, course: Course) -> None:
    """Fill available seats from the FIFO queue while the course row is locked."""
    while course.registered < course.capacity:
        queue = _waitlist_rows(db, course.id)
        if not queue:
            return
        entry = queue[0]
        duplicate = db.scalar(
            select(Registration).where(
                Registration.user_id == entry.user_id,
                Registration.course_id == course.id,
            )
        )
        db.delete(entry)
        db.flush()
        if duplicate:
            continue
        db.add(
            Registration(
                user_id=entry.user_id,
                course_id=course.id,
                registered_at=datetime.now(timezone.utc),
            )
        )
        course.registered += 1
        db.flush()


def _queue_position(db: Session, entry: WaitlistEntry) -> int:
    entries = _waitlist_rows(db, entry.course_id)
    return next((index for index, row in enumerate(entries, start=1) if row.id == entry.id), 0)


@router.get("/courses")
def list_courses(
    request: Request,
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    user, session, client_ip = ctx
    check_dynamic_rate_limit(
        db, client_ip, "/api/courses", request.method, user.username,
        request_id=request.headers.get("x-request-id"),
    )

    stmt = select(Course)
    count_stmt = select(func.count()).select_from(Course)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        cond = or_(
            Course.code.ilike(pattern),
            Course.name.ilike(pattern),
            Course.schedule.ilike(pattern),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = db.scalar(count_stmt) or 0
    items = db.scalars(
        stmt.order_by(Course.code.asc()).offset((page - 1) * page_size).limit(page_size)
    ).all()

    return {
        "items": [_serialize_course(c) for c in items],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/courses/{course_id}")
def get_course(
    course_id: int,
    _: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy học phần."},
        )
    return _serialize_course(course)


@router.post("/registrations", status_code=201)
def register_course(
    body: RegistrationCreateRequest,
    request: Request,
    response: Response,
    ctx: tuple[User, LoginSession, str] = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    user, session, client_ip = ctx
    ua = request.headers.get("user-agent", "")[:512]
    interaction = request.headers.get("x-interaction-telemetry", "")
    challenge_verified = request.headers.get("x-challenge-verified", "")

    evaluate_registration_bot_risk(
        db=db,
        user=user,
        client_ip=client_ip,
        user_agent=ua,
        interaction_header=interaction,
        challenge_verified_header=challenge_verified,
        session_id=session.id,
        request_id=request.headers.get("x-request-id"),
        course_id=body.course_id,
    )
    check_dynamic_rate_limit(
        db, client_ip, "/api/registrations", "POST", user.username,
        request_id=request.headers.get("x-request-id"),
    )

    course = _lock_course(db, body.course_id)
    if not course:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Học phần không tồn tại."},
        )

    was_waitlisted = db.scalar(
        select(WaitlistEntry.id).where(
            WaitlistEntry.user_id == user.id,
            WaitlistEntry.course_id == course.id,
        )
    ) is not None
    _promote_waitlisted_students(db, course)

    existing = db.scalar(
        select(Registration).where(
            Registration.user_id == user.id,
            Registration.course_id == course.id,
        )
    )
    if existing:
        if was_waitlisted:
            db.commit()
            response.status_code = 200
            return {
                "status": "registered",
                "course_id": course.id,
                "message": "Bạn đã được chuyển từ hàng đợi vào học phần.",
            }
        raise HTTPException(
            status_code=409,
            detail={"error": "CONFLICT", "message": f"Bạn đã đăng ký học phần {course.code} trước đó."},
        )

    queued = db.scalar(
        select(WaitlistEntry).where(
            WaitlistEntry.user_id == user.id,
            WaitlistEntry.course_id == course.id,
        )
    )
    if queued:
        db.commit()
        response.status_code = 202
        return {
            "status": "queued",
            "waitlist_id": queued.id,
            "course_id": course.id,
            "position": _queue_position(db, queued),
        }

    queue = _waitlist_rows(db, course.id)
    if queue or course.registered >= course.capacity:
        queued = WaitlistEntry(user_id=user.id, course_id=course.id, queued_at=datetime.now(timezone.utc))
        db.add(queued)
        db.flush()
        position = _queue_position(db, queued)
        db.commit()
        response.status_code = 202
        return {
            "status": "queued",
            "waitlist_id": queued.id,
            "course_id": course.id,
            "position": position,
        }

    now = datetime.now(timezone.utc)
    course.registered += 1
    reg = Registration(user_id=user.id, course_id=course.id, registered_at=now)
    db.add(reg)
    db.commit()
    db.refresh(reg)

    return {
        "id": reg.id,
        "course_id": reg.course_id,
        "registered_at": reg.registered_at.isoformat().replace("+00:00", "Z"),
    }


@router.get("/registrations/me")
def list_my_registrations(
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Registration, Course)
        .join(Course, Registration.course_id == Course.id)
        .where(Registration.user_id == user.id)
        .order_by(Registration.registered_at.desc())
    ).all()

    return {
        "items": [
            {
                "id": reg.id,
                "course": _serialize_course(course),
                "registered_at": reg.registered_at.isoformat().replace("+00:00", "Z"),
            }
            for reg, course in rows
        ]
    }


@router.get("/registrations/waitlist/me")
def list_my_waitlist_entries(
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    entries = db.scalars(
        select(WaitlistEntry)
        .where(WaitlistEntry.user_id == user.id)
        .order_by(WaitlistEntry.queued_at.asc(), WaitlistEntry.id.asc())
    ).all()
    return {
        "items": [
            {
                "id": entry.id,
                "course": _serialize_course(db.get(Course, entry.course_id)),
                "queued_at": entry.queued_at.isoformat().replace("+00:00", "Z"),
                "position": _queue_position(db, entry),
            }
            for entry in entries
        ]
    }


@router.delete("/registrations/waitlist/{entry_id}")
def cancel_waitlist_entry(
    entry_id: int,
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    entry = db.get(WaitlistEntry, entry_id)
    if not entry or entry.user_id != user.id:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy yêu cầu trong hàng đợi."},
        )
    course = _lock_course(db, entry.course_id)
    entry = db.scalar(
        select(WaitlistEntry)
        .where(WaitlistEntry.id == entry_id, WaitlistEntry.user_id == user.id)
        .with_for_update()
    )
    if not entry:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Yêu cầu đã được xử lý khỏi hàng đợi."},
        )
    db.delete(entry)
    if course:
        _promote_waitlisted_students(db, course)
    db.commit()
    return {"message": "removed"}


@router.delete("/registrations/{registration_id}")
def cancel_registration(
    registration_id: int,
    user: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    return remove_registration(db, registration_id, user.id)


def remove_registration(db: Session, registration_id: int, student_id: int):
    reg = db.get(Registration, registration_id)
    if not reg or reg.user_id != student_id:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy bản ghi đăng ký học phần."},
        )

    course = _lock_course(db, reg.course_id)
    reg = db.scalar(
        select(Registration).where(Registration.id == registration_id).with_for_update()
    )
    if not reg or reg.user_id != student_id:
        raise HTTPException(
            status_code=404,
            detail={"error": "NOT_FOUND", "message": "Không tìm thấy bản ghi đăng ký học phần."},
        )
    db.delete(reg)
    if course and course.registered > 0:
        course.registered -= 1
        _promote_waitlisted_students(db, course)
    db.commit()
    return {"message": "ok"}
