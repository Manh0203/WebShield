from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, Column, DateTime, Integer, String

from app.database.connection import Base


class SecuritySetting(Base):
    """Persisted gateway & behavioral risk policy thresholds (single config row id=1)."""

    __tablename__ = "security_settings"

    id = Column(Integer, primary_key=True, default=1)
    rate_limit_per_minute = Column(Integer, default=30, nullable=False)
    risk_threshold_delay = Column(Integer, default=50, nullable=False)
    risk_threshold_challenge = Column(Integer, default=70, nullable=False)
    risk_threshold_block = Column(Integer, default=85, nullable=False)
    mode = Column(String(20), default="blocking", nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        CheckConstraint("rate_limit_per_minute > 0", name="check_rate_limit_positive"),
        CheckConstraint("risk_threshold_delay BETWEEN 0 AND 100", name="check_delay_range"),
        CheckConstraint("risk_threshold_challenge BETWEEN 0 AND 100", name="check_challenge_range"),
        CheckConstraint("risk_threshold_block BETWEEN 0 AND 100", name="check_block_range"),
        CheckConstraint("mode IN ('detection_only', 'blocking')", name="check_policy_mode"),
    )
