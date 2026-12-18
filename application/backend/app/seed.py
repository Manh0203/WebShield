"""Seed demo records. Run inside the backend container: docker compose exec backend python -m app.seed."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.core.security import hash_password as default_hash_password
from app.database.connection import SessionLocal
from app.models import (
    Alert,
    BlockedEntity,
    Course,
    LoginHistory,
    Registration,
    SecurityEvent,
    SecuritySetting,
    User,
)

COURSES = [
    ("IT301", "An toàn thông tin", 3, 40, 38, "Thứ 2, tiết 1-3"),
    ("IT305", "Lập trình mạng", 3, 45, 31, "Thứ 3, tiết 4-6"),
    ("IT402", "Điện toán đám mây", 3, 50, 48, "Thứ 4, tiết 1-3"),
    ("CS310", "Trí tuệ nhân tạo", 4, 35, 22, "Thứ 5, tiết 7-10"),
    ("SE304", "Kiến trúc phần mềm", 3, 40, 40, "Thứ 6, tiết 1-3"),
    ("NT208", "Mật mã học ứng dụng", 3, 45, 27, "Thứ 7, tiết 4-6"),
    ("IT302", "Mạng máy tính", 3, 40, 24, "Thứ 2, tiết 4-6"),
    ("IT303", "Cơ sở dữ liệu", 3, 45, 35, "Thứ 3, tiết 1-3"),
    ("IT304", "Lập trình Python", 3, 40, 19, "Thứ 4, tiết 4-6"),
    ("IT306", "Công nghệ web", 3, 40, 33, "Thứ 5, tiết 1-3"),
    ("IT307", "Hệ điều hành", 3, 40, 29, "Thứ 6, tiết 4-6"),
    ("IT308", "Cấu trúc dữ liệu", 3, 45, 30, "Thứ 7, tiết 1-3"),
    ("IT309", "Giải thuật", 3, 40, 21, "Thứ 2, tiết 7-9"),
    ("IT311", "Học máy", 3, 40, 36, "Thứ 3, tiết 7-9"),
    ("IT312", "Khoa học dữ liệu", 3, 40, 18, "Thứ 4, tiết 7-9"),
    ("IT313", "Kiểm thử phần mềm", 3, 40, 15, "Thứ 5, tiết 4-6"),
    ("IT314", "Kỹ thuật phần mềm", 3, 45, 28, "Thứ 6, tiết 7-9"),
    ("IT315", "Đồ họa máy tính", 3, 35, 12, "Thứ 7, tiết 7-9"),
    ("IT316", "Lập trình di động", 3, 40, 26, "Thứ 2, tiết 10-12"),
    ("IT317", "Hệ phân tán", 3, 40, 25, "Thứ 3, tiết 10-12"),
    ("IT319", "Quản trị mạng", 3, 40, 22, "Thứ 4, tiết 10-12"),
    ("IT320", "Thiết kế giao diện", 3, 40, 31, "Thứ 5, tiết 10-12"),
    ("IT321", "Kiến trúc máy tính", 3, 45, 34, "Thứ 6, tiết 10-12"),
    ("IT322", "Toán rời rạc", 3, 50, 37, "Thứ 2, tiết 1-3"),
    ("IT323", "Xác suất thống kê", 3, 50, 41, "Thứ 3, tiết 1-3"),
    ("IT324", "Đại số tuyến tính", 3, 50, 39, "Thứ 4, tiết 1-3"),
    ("IT325", "Giải tích", 3, 50, 42, "Thứ 5, tiết 1-3"),
    ("IT326", "Xử lý ảnh", 3, 35, 17, "Thứ 6, tiết 1-3"),
    ("IT327", "Lập trình Java", 3, 40, 29, "Thứ 7, tiết 1-3"),
    ("IT328", "Internet vạn vật", 3, 35, 16, "Thứ 7, tiết 4-6"),
]

EVENTS = [
    ("sqli", "gateway", "blocked", 403, 95, "942100", "/api/courses?q=' OR 1=1--", "SQL Injection Attack Detected via libinjection"),
    ("xss", "gateway", "blocked", 403, 86, "941100", "/api/courses?q=<script>alert(1)</script>", "XSS Attack Detected via libinjection"),
    ("bot", "backend", "challenged", 429, 78, "BOT-042", "/api/registrations", "Tần suất 40 yêu cầu/10 giây với khoảng cách đều"),
    ("brute_force", "backend", "blocked", 429, 90, "AUTH-108", "/api/auth/login", "5 lần đăng nhập thất bại liên tiếp trong 60 giây"),
    ("rate_limit", "gateway", "delayed", 429, 62, "NGX-LIMIT", "/api/courses", "Vượt ngưỡng giới hạn tốc độ Nginx limit_req"),
    ("other", "gateway", "allowed", 200, 0, None, "/api/courses", "Normal traffic"),
]


def seed(db, hash_password=default_hash_password):
    now = datetime.now(timezone.utc)

    if not db.get(SecuritySetting, 1):
        db.add(
            SecuritySetting(
                id=1,
                rate_limit_per_minute=30,
                risk_threshold_delay=50,
                risk_threshold_challenge=70,
                risk_threshold_block=85,
                mode="blocking",
            )
        )

    users = {u.username: u for u in db.scalars(select(User))}
    for i in range(51):
        name = f"sv{i:03d}" if i else "admin"
        if name in users:
            continue
        full_name = "Security Admin" if i == 0 else ("Nguyễn Văn A" if i == 1 else f"Sinh viên {i:03d}")
        users[name] = User(
            username=name,
            full_name=full_name,
            role="student" if i else "admin",
            password_hash=hash_password("Student@123" if i else "Admin@123"),
        )
        db.add(users[name])
    db.flush()

    existing_courses = {c.code: c for c in db.scalars(select(Course))}
    for code, title, credits, capacity, registered, schedule in COURSES:
        if code not in existing_courses:
            c = Course(
                code=code,
                name=title,
                credits=credits,
                capacity=capacity,
                registered=registered,
                schedule=schedule,
            )
            db.add(c)
            existing_courses[code] = c
    db.flush()

    sv001 = users.get("sv001")
    it305 = existing_courses.get("IT305")
    if sv001 and it305:
        has_reg = db.scalar(
            select(Registration.id).where(
                Registration.user_id == sv001.id,
                Registration.course_id == it305.id,
            )
        )
        if not has_reg:
            db.add(Registration(user_id=sv001.id, course_id=it305.id, registered_at=now - timedelta(days=2)))

    history = set(
        db.scalars(select(LoginHistory.user_agent).where(LoginHistory.user_agent.like("WebShieldDemo/%")))
    )
    events = set(
        db.scalars(select(SecurityEvent.request_id).where(SecurityEvent.request_id.like("demo-p1-%")))
    )
    alerts = set(db.scalars(select(Alert.title).where(Alert.title.like("[Demo %"))))

    for i in range(60):
        user = users[f"sv{1 + i % 50:03d}"]
        ip = "10.0.0.9" if i % 6 == 3 else f"192.0.2.{i + 1}"
        event_time = now - timedelta(minutes=8 * i)
        agent = f"WebShieldDemo/{i + 1}"
        if agent not in history:
            db.add(
                LoginHistory(
                    user_id=user.id,
                    username=user.username,
                    time=event_time,
                    ip=ip,
                    browser="Python-urllib/3.11" if i % 4 == 0 else "Chrome 120",
                    os="Linux" if i % 4 == 0 else "Windows 11",
                    user_agent=agent,
                    success=i % 4 != 0,
                    is_new_device=i % 4 == 1,
                )
            )

        request_id = f"demo-p1-{i + 1}"
        if request_id not in events:
            kind, source, action, status, score, rule, path, msg = EVENTS[i % len(EVENTS)]
            db.add(
                SecurityEvent(
                    time=event_time,
                    ip=ip,
                    username=user.username if source == "backend" else None,
                    type=kind,
                    source=source,
                    action=action,
                    status=status,
                    path=path,
                    method="GET" if path.startswith("/api/courses") else "POST",
                    risk_score=score,
                    severity="high" if score >= 70 else "medium" if score else "low",
                    rule_id=rule,
                    rule_msg=msg,
                    request_id=request_id,
                    reasons=[{"rule": f"demo_{kind}", "points": score, "detail": msg}] if score else [],
                    recommendation="Kiểm tra sự kiện trong SOC Forensics và thêm IP vào Blocklist nếu cần."
                    if score
                    else None,
                )
            )

        if i < 20:
            title = f"[Demo {i + 1}] Kiểm tra hoạt động đăng nhập"
            if title not in alerts:
                db.add(
                    Alert(
                        user_id=user.id,
                        time=event_time,
                        title=title,
                        severity="high" if i == 0 else "medium",
                        detail=f"Hoạt động đăng nhập mô phỏng từ IP {ip}.",
                        recommendation="Kiểm tra các phiên đăng nhập và đổi mật khẩu nếu cần.",
                        is_read=i % 3 == 2,
                    )
                )

    has_block = db.scalar(select(BlockedEntity.id).where(BlockedEntity.target == "10.0.0.9"))
    if not has_block:
        db.add(
            BlockedEntity(
                target_type="ip",
                target="10.0.0.9",
                reason="Bot đăng ký học phần & Brute-force đăng nhập (demo)",
                created_at=now,
                expires_at=now + timedelta(hours=12),
                created_by="auto",
            )
        )

    db.flush()
    return {
        model.__tablename__: db.scalar(select(func.count()).select_from(model))
        for model in (User, Course, LoginHistory, SecurityEvent, Alert, BlockedEntity, SecuritySetting)
    }


if __name__ == "__main__":
    with SessionLocal.begin() as db:
        counts = seed(db, default_hash_password)
    print("Seed OK", counts)
