from datetime import datetime, timezone

from contextvars import ContextVar

from sqlalchemy import (
    Column,
    Integer,
    String,
    DateTime,
    Text,
    JSON,
    CheckConstraint
)

from app.database.connection import Base


request_protocol = ContextVar("request_protocol", default=None)


class SecurityEvent(Base):
    __tablename__ = "security_events"

    id = Column(Integer, primary_key=True)

    time = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True
    )

    ip = Column(
        String(45),
        nullable=False,
        index=True
    )

    username = Column(String(50), index=True)

    type = Column(
        String(30),
        nullable=False,
        index=True
    )

    method = Column(String(20))
    protocol = Column(String(20), default=lambda: request_protocol.get())

    path = Column(Text, nullable=False)

    status = Column(Integer)

    risk_score = Column(
        Integer,
        default=0,
        nullable=False,
        index=True
    )

    severity = Column(
        String(10),
        nullable=False
    )

    action = Column(
        String(20),
        nullable=False,
        index=True
    )

    source = Column(
        String(20),
        nullable=False
    )

    rule_id = Column(String(64))

    rule_msg = Column(Text)

    user_agent = Column(Text)

    request_id = Column(String(128), index=True)

    reasons = Column(JSON, default=list, nullable=False)

    recommendation = Column(Text)

    __table_args__ = (
        CheckConstraint(
            "risk_score BETWEEN 0 AND 100",
            name="check_risk_score"
        ),
        CheckConstraint(
            "severity IN ('low', 'medium', 'high')",
            name="check_event_severity"
        ),
        CheckConstraint(
            "source IN ('gateway', 'backend')",
            name="check_event_source"
        ),
        CheckConstraint(
            "type IN ('sqli', 'xss', 'brute_force', "
            "'bot', 'rate_limit', 'other')",
            name="check_event_type"
        ),
        CheckConstraint(
            "action IN ('allowed', 'detected', 'delayed', "
            "'challenged', 'blocked')",
            name="check_event_action"
        ),
    )