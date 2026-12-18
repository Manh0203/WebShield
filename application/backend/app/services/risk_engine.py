import math
import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, or_, select, text
from sqlalchemy.orm import Session

from app.models import Alert, BlockedEntity, RiskActivity, RiskChallenge, SecurityEvent, SecuritySetting, User
from app.schemas.api import GatewayEventRequest

def reset_runtime_windows() -> None:
    """Compatibility shim; rate and bot windows are persisted in the database."""


def _subject_key(username: str | None, client_ip: str) -> str:
    return f"user:{username}" if username else f"ip:{client_ip}"


def _utc_timestamp(value: datetime) -> float:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).timestamp()


def _utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _lock_activity_window(db: Session, activity_type: str, subject_key: str) -> None:
    """Serialize a subject's rolling window across PostgreSQL worker processes."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:window_key, 0))"),
            {"window_key": f"webshield-risk:{activity_type}:{subject_key}"},
        )


def clear_user_bot_window(db: Session, username: str, client_ip: str, session_id: int) -> None:
    key = _subject_key(username, client_ip)
    now = datetime.now(timezone.utc)
    _lock_activity_window(db, "registration", key)
    key = f"session:{session_id}"
    grant = db.get(RiskChallenge, key)
    if grant is None:
        db.add(RiskChallenge(subject_key=key, expires_at=now + timedelta(seconds=120)))
    else:
        grant.expires_at = now + timedelta(seconds=120)
    db.commit()


def get_or_create_settings(db: Session) -> SecuritySetting:
    cfg = db.get(SecuritySetting, 1)
    if not cfg:
        cfg = SecuritySetting(
            id=1,
            rate_limit_per_minute=30,
            risk_threshold_delay=50,
            risk_threshold_challenge=70,
            risk_threshold_block=85,
            mode="blocking",
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def find_active_block(db: Session, client_ip: str, username: str | None = None) -> BlockedEntity | None:
    now = datetime.now(timezone.utc)
    conditions = [and_(BlockedEntity.target_type == "ip", BlockedEntity.target == client_ip)]
    if username:
        conditions.append(and_(BlockedEntity.target_type == "user", BlockedEntity.target == username))
    return db.scalar(
        select(BlockedEntity).where(
            and_(
                BlockedEntity.expires_at > now,
                or_(*conditions),
            )
        )
    )


def create_block(
    db: Session,
    target_type: str,
    target: str,
    reason: str,
    duration_minutes: int,
    created_by: str,
) -> BlockedEntity:
    now = datetime.now(timezone.utc)
    entity = BlockedEntity(
        target_type=target_type,
        target=target,
        reason=reason,
        created_at=now,
        expires_at=now + timedelta(minutes=duration_minutes),
        created_by=created_by,
    )
    db.add(entity)
    db.commit()
    db.refresh(entity)
    return entity


def check_dynamic_rate_limit(
    db: Session,
    client_ip: str,
    path: str,
    method: str,
    username: str | None = None,
    request_id: str | None = None,
) -> None:
    """Enforce a database-backed per-minute limit shared by every backend worker."""
    cfg = get_or_create_settings(db)
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=60)
    key = _subject_key(username, client_ip)
    _lock_activity_window(db, "api_rate", key)
    count = db.scalar(
        select(func.count()).select_from(RiskActivity).where(
            RiskActivity.activity_type == "api_rate",
            RiskActivity.subject_key == key,
            RiskActivity.occurred_at > cutoff,
        )
    ) or 0
    db.add(RiskActivity(
        activity_type="api_rate", subject_key=key, occurred_at=now, value=path[:100]
    ))
    count += 1

    if count > cfg.rate_limit_per_minute:
        action = "blocked" if cfg.mode == "blocking" else "detected"
        status_code = 429 if cfg.mode == "blocking" else 200
        ev = SecurityEvent(
            time=now,
            ip=client_ip,
            username=username,
            type="rate_limit",
            method=method,
            path=path,
            status=status_code,
            risk_score=65,
            severity="medium",
            action=action,
            source="backend",
            rule_id="RATE-LIMIT-PER-MIN",
            rule_msg=f"Vượt ngưỡng {cfg.rate_limit_per_minute} yêu cầu/phút ({count} req/60s)",
            reasons=[
                {
                    "rule": "api_rate_limit_exceeded",
                    "points": 65,
                    "detail": f"{count} yêu cầu trong 60 giây (ngưỡng cấu hình: {cfg.rate_limit_per_minute}/phút)",
                }
            ],
            recommendation="Tạm thời điều tiết tốc độ (429 Too Many Requests) hoặc kiểm tra bot/script.",
            request_id=request_id,
        )
        db.add(ev)
    db.commit()
    if count > cfg.rate_limit_per_minute:
        if cfg.mode == "blocking":
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "TOO_MANY_REQUESTS",
                    "message": f"Quá giới hạn tốc độ ({cfg.rate_limit_per_minute} yêu cầu/phút). Vui lòng thử lại sau.",
                    "retry_after": 15,
                    "rule_id": "RATE-LIMIT-PER-MIN",
                },
            )


def record_failed_login_attempt(
    db: Session,
    username: str,
    client_ip: str,
    user_agent: str,
    user_obj: User | None,
    request_id: str | None = None,
) -> None:
    """Track failed login attempts; trigger brute_force SecurityEvent, Alert, and 429 on bursts."""
    cfg = get_or_create_settings(db)
    now = datetime.now(timezone.utc)
    key = _subject_key(username, client_ip)
    _lock_activity_window(db, "login_fail", key)
    cutoff = now - timedelta(seconds=60)
    db.add(RiskActivity(
        activity_type="login_fail", subject_key=key, occurred_at=now
    ))
    fail_count = (db.scalar(
        select(func.count()).select_from(RiskActivity).where(
            RiskActivity.activity_type == "login_fail",
            RiskActivity.subject_key == key,
            RiskActivity.occurred_at > cutoff,
        )
    ) or 0) + 1
    db.commit()

    if fail_count >= 5:
        score = min(100, 65 + fail_count * 4)
        action = "blocked" if cfg.mode == "blocking" else "detected"
        ev = SecurityEvent(
            time=now,
            ip=client_ip,
            username=username,
            type="brute_force",
            method="POST",
            path="/api/auth/login",
            status=429 if cfg.mode == "blocking" else 401,
            risk_score=score,
            severity="high",
            action=action,
            source="backend",
            rule_id="AUTH-108",
            rule_msg=f"{fail_count} lần đăng nhập thất bại liên tiếp trong 60 giây",
            user_agent=user_agent[:512],
            reasons=[
                {
                    "rule": "failed_login_burst",
                    "points": 50,
                    "detail": f"{fail_count} lần sai mật khẩu cho tài khoản {username} trong 60s",
                },
                {
                    "rule": "credential_stuffing_velocity",
                    "points": score - 50,
                    "detail": f"IP nguồn {client_ip} gửi yêu cầu dò mật khẩu liên tục",
                },
            ],
            recommendation="Áp dụng giới hạn tốc độ đăng nhập (429) và cảnh báo chủ tài khoản.",
            request_id=request_id,
        )
        db.add(ev)

        if user_obj is not None:
            recent_alert = db.scalar(
                select(Alert).where(
                    and_(
                        Alert.user_id == user_obj.id,
                        Alert.time > now - timedelta(minutes=5),
                        Alert.title.like("%đăng nhập thất bại%"),
                    )
                )
            )
            if not recent_alert:
                db.add(
                    Alert(
                        user_id=user_obj.id,
                        time=now,
                        severity="high",
                        title="Nhiều lần đăng nhập thất bại",
                        detail=f"Phát hiện {fail_count} lần sai mật khẩu liên tiếp vào tài khoản {username} từ IP {client_ip}.",
                        recommendation="Đổi mật khẩu ngay và thu hồi các phiên đăng nhập lạ trong Student Security Center.",
                        is_read=False,
                    )
                )
        db.commit()

        if cfg.mode == "blocking":
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "TOO_MANY_REQUESTS",
                    "message": "Phát hiện nhiều lần đăng nhập thất bại liên tiếp. Vui lòng chờ trước khi thử lại.",
                    "retry_after": 15,
                    "rule_id": "AUTH-108",
                },
            )


def evaluate_registration_bot_risk(
    db: Session,
    user: User,
    client_ip: str,
    user_agent: str,
    interaction_header: str,
    challenge_verified_header: str,
    session_id: int,
    request_id: str | None = None,
    course_id: int | None = None,
) -> None:
    """
    Behavioral Bot Detection & Risk Scoring (0-100) for POST /api/registrations.
    Scores persisted request rate, timing regularity, repeated courses, and interaction signals.
    """
    cfg = get_or_create_settings(db)
    now_utc = datetime.now(timezone.utc)
    key = _subject_key(user.username, client_ip)
    cutoff = now_utc - timedelta(seconds=10)
    _lock_activity_window(db, "registration", key)
    grant = db.get(RiskChallenge, f"session:{session_id}")
    verified_until = _utc_datetime(grant.expires_at) if grant else None
    if (
        challenge_verified_header.lower() == "passed"
        and verified_until is not None
        and verified_until > now_utc
    ):
        db.execute(delete(RiskActivity).where(
            RiskActivity.activity_type == "registration",
            RiskActivity.subject_key == key,
        ))
        db.delete(grant)
        db.commit()
        return

    activities = db.scalars(
        select(RiskActivity)
        .where(
            RiskActivity.activity_type == "registration",
            RiskActivity.subject_key == key,
            RiskActivity.occurred_at > cutoff,
        )
        .order_by(RiskActivity.occurred_at.asc(), RiskActivity.id.asc())
    ).all()
    db.add(RiskActivity(
        activity_type="registration",
        subject_key=key,
        occurred_at=now_utc,
        value=str(course_id) if course_id is not None else None,
    ))
    db.flush()
    timestamps = [_utc_timestamp(row.occurred_at) for row in activities] + [now_utc.timestamp()]
    db.commit()

    req_count = len(timestamps)
    reasons: list[dict] = []
    score = 0

    if req_count >= 8:
        score += 45
        reasons.append(
            {
                "rule": "high_request_rate",
                "points": 45,
                "detail": f"{req_count} yêu cầu POST /api/registrations trong 10 giây (ngưỡng: 8 req/10s)",
            }
        )
    elif req_count >= 4:
        score += 28
        reasons.append(
            {
                "rule": "elevated_request_rate",
                "points": 28,
                "detail": f"{req_count} yêu cầu đăng ký học phần trong 10 giây",
            }
        )

    repeated_course_count = sum(1 for row in activities if row.value == str(course_id)) + 1
    if course_id is not None and repeated_course_count >= 5:
        score += 25
        reasons.append(
            {
                "rule": "repeated_course",
                "points": 25,
                "detail": f"{repeated_course_count} lần thử đăng ký cùng học phần trong 10 giây",
            }
        )
    if len(timestamps) >= 4:
        intervals = [timestamps[i] - timestamps[i - 1] for i in range(1, len(timestamps))]
        mean_iv = sum(intervals) / len(intervals)
        variance = sum((x - mean_iv) ** 2 for x in intervals) / len(intervals)
        stdev_ms = math.sqrt(variance) * 1000.0
        if stdev_ms < 180.0:
            score += 32
            reasons.append(
                {
                    "rule": "regular_interval",
                    "points": 32,
                    "detail": f"Độ lệch chuẩn khoảng cách {stdev_ms:.1f} ms (dấu hiệu bot/script tự động)",
                }
            )

    interaction_signal = interaction_header.strip().lower()
    if interaction_signal == "bot":
        # This explicit value is the UI/test simulator's untrusted bot marker.
        # Treat it as a challenge trigger so no early burst request slips through.
        points = max(15, cfg.risk_threshold_challenge)
        score += points
        reasons.append(
            {
                "rule": "bot_interaction_marker",
                "points": points,
                "detail": "Yêu cầu mang dấu hiệu bot từ bộ mô phỏng telemetry.",
            }
        )
    elif interaction_signal == "none" or interaction_signal == "script" or (req_count >= 4 and not interaction_signal):
        score += 15
        reasons.append(
            {
                "rule": "missing_interaction_telemetry",
                "points": 15,
                "detail": "Thiếu tín hiệu tương tác người dùng hợp lệ trước khi gửi đăng ký",
            }
        )

    ua_l = (user_agent or "").lower()
    if any(tool in ua_l for tool in ("python", "curl", "httpie", "postman", "bot")):
        score += 15
        reasons.append(
            {
                "rule": "automated_user_agent",
                "points": 15,
                "detail": f"User-Agent tự động ({user_agent[:60]})",
            }
        )

    score = min(100, score)
    if score < cfg.risk_threshold_delay:
        return

    severity = "high" if score >= cfg.risk_threshold_challenge else "medium"
    now_utc = datetime.now(timezone.utc)

    if cfg.mode == "detection_only":
        db.add(
            SecurityEvent(
                time=now_utc,
                ip=client_ip,
                username=user.username,
                type="bot",
                method="POST",
                path="/api/registrations",
                status=201,
                risk_score=score,
                severity=severity,
                action="detected",
                source="backend",
                rule_id="BOT-042",
                rule_msg=f"Detection Mode: phát hiện hành vi nghi bot ({req_count} req/10s)",
                user_agent=user_agent[:512],
                reasons=reasons,
                recommendation="Theo dõi thêm hoặc chuyển sang Blocking Mode để kích hoạt thử thách.",
                request_id=request_id,
            )
        )
        db.commit()
        return

    if score >= cfg.risk_threshold_block:
        db.add(
            SecurityEvent(
                time=now_utc,
                ip=client_ip,
                username=user.username,
                type="bot",
                method="POST",
                path="/api/registrations",
                status=403,
                risk_score=score,
                severity="high",
                action="blocked",
                source="backend",
                rule_id="BOT-042",
                rule_msg=f"Chặn bot đăng ký học phần ({req_count} req/10s, Risk Score {score})",
                user_agent=user_agent[:512],
                reasons=reasons,
                recommendation="Tạm hạn chế tài khoản 30 phút và yêu cầu xác minh danh tính.",
                request_id=request_id,
            )
        )
        create_block(
            db,
            target_type="user",
            target=user.username,
            reason=f"Auto-block Bot đăng ký học phần (Risk Score {score}/100)",
            duration_minutes=30,
            created_by="auto",
        )
        db.add(
            Alert(
                user_id=user.id,
                time=now_utc,
                severity="high",
                title="Phát hiện bot đăng ký học phần tự động",
                detail=f"Tài khoản {user.username} gửi {req_count} yêu cầu trong 10 giây từ IP {client_ip} (Risk Score: {score}/100).",
                recommendation="Ngừng sử dụng script tự động khi đăng ký học phần.",
                is_read=False,
            )
        )
        db.commit()
        raise HTTPException(
            status_code=403,
            detail={
                "error": "BLOCKED",
                "message": f"Yêu cầu bị chặn do hành vi bot tự động (Risk Score: {score}/100).",
                "rule_id": "BOT-042",
            },
        )

    if score >= cfg.risk_threshold_challenge:
        db.add(
            SecurityEvent(
                time=now_utc,
                ip=client_ip,
                username=user.username,
                type="bot",
                method="POST",
                path="/api/registrations",
                status=429,
                risk_score=score,
                severity="high",
                action="challenged",
                source="backend",
                rule_id="BOT-042",
                rule_msg=f"Nghi ngờ bot đăng ký ({req_count} req/10s) — yêu cầu CAPTCHA",
                user_agent=user_agent[:512],
                reasons=reasons,
                recommendation="Yêu cầu người dùng hoàn tất xác minh CAPTCHA trước khi đăng ký.",
                request_id=request_id,
            )
        )
        db.commit()
        raise HTTPException(
            status_code=429,
            detail={
                "error": "CHALLENGE_REQUIRED",
                "message": f"Phát hiện tần suất đăng ký bất thường ({req_count} req/10s, Risk Score: {score}/100). Vui lòng xác minh không phải bot.",
                "rule_id": "BOT-042",
            },
        )

    # Delay band (risk_threshold_delay <= score < risk_threshold_challenge)
    db.add(
        SecurityEvent(
            time=now_utc,
            ip=client_ip,
            username=user.username,
            type="bot",
            method="POST",
            path="/api/registrations",
            status=201,
            risk_score=score,
            severity="medium",
            action="delayed",
            source="backend",
            rule_id="BOT-041",
            rule_msg=f"Làm chậm nhẹ yêu cầu có tần suất cao ({req_count} req/10s)",
            user_agent=user_agent[:512],
            reasons=reasons,
            recommendation="Theo dõi nếu tần suất tiếp tục tăng vượt ngưỡng Challenge.",
            request_id=request_id,
        )
    )
    db.commit()
    time.sleep(0.35)


def lock_request(db: Session, request_id: str | None) -> None:
    """Serialize ingestion, retries and the fallback HTTP audit row."""
    if request_id:
        _lock_activity_window(db, "event", request_id)


def ingest_gateway_event_record(db: Session, event: GatewayEventRequest) -> SecurityEvent:
    """Normalize a Gateway WAF / Nginx rate-limit event into SecurityEvent."""
    if event.request_id:
        lock_request(db, event.request_id)
        existing = db.scalar(
            select(SecurityEvent).where(
                SecurityEvent.request_id == event.request_id,
            )
        )
        if existing:
            # Replace the generic backend access row with the richer edge decision.
            if existing.rule_id == "API-REQUEST":
                db.delete(existing)
                db.flush()
            else:
                db.commit()
                return existing

    rule_id = (event.rule_id or "").strip()
    msg_l = (event.rule_msg or "").lower()

    if rule_id.startswith("942") or "sql" in msg_l:
        event_type = "sqli"
        base_score = 95 if event.action == "blocked" else 75
        rec = "Giữ nguyên trạng thái chặn tại Edge WAF (OWASP CRS 942xxx) và kiểm tra IP nguồn."
    elif rule_id.startswith("941") or "xss" in msg_l or "script" in msg_l:
        event_type = "xss"
        base_score = 88 if event.action == "blocked" else 68
        rec = "Chặn payload XSS tại Gateway WAF (OWASP CRS 941xxx) và giữ cơ chế Bearer Token."
    elif rule_id.startswith("BOT-LOG"):
        event_type = "bot"
        base_score = event.risk_score if event.risk_score is not None else 35
        rec = "Điểm bot lấy từ Access Log chỉ là tín hiệu phát hiện; luồng đăng ký vẫn được kiểm soát riêng bởi backend."
    elif event.status == 429 or "limit_req" in msg_l or "rate" in msg_l:
        event_type = "rate_limit"
        base_score = 62
        rec = "Điều tiết tốc độ gửi yêu cầu từ IP nguồn (Nginx limit_req)."
    else:
        event_type = "other"
        base_score = 70 if event.action == "blocked" else 35 if event.action == "detected" else 0
        rec = "Đối chiếu mã luật và đường dẫn bên dưới với thao tác của người dùng trước khi quyết định chặn."

    severity = "high" if base_score >= 70 else "medium" if base_score >= 40 else "low"
    reasons = []
    if base_score > 0:
        reasons.append(
            {
                "rule": f"owasp_crs_{rule_id}" if rule_id else f"gateway_{event_type}",
                "points": base_score,
                "detail": event.rule_msg or f"Gateway {event.action} on {event.method} {event.path}",
            }
        )

    row = SecurityEvent(
        time=event.timestamp,
        ip=event.client_ip[:45],
        type=event_type,
        method=event.method[:20],
        protocol=event.protocol,
        path=event.path.split("?", 1)[0][:2048],
        status=event.status,
        risk_score=base_score,
        severity=severity,
        action=event.action,
        source="gateway",
        rule_id=rule_id[:64] if rule_id else None,
        rule_msg=event.rule_msg,
        user_agent=event.user_agent,
        request_id=event.request_id,
        reasons=reasons,
        recommendation=rec,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
