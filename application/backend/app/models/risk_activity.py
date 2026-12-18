from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Index, Integer, String

from app.database.connection import Base


class RiskActivity(Base):
    """Persisted rolling-window inputs shared by all backend workers."""

    __tablename__ = "risk_activities"

    id = Column(Integer, primary_key=True)
    subject_key = Column(String(160), nullable=False)
    activity_type = Column(String(24), nullable=False)
    occurred_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    value = Column(String(100))

    __table_args__ = (
        Index("ix_risk_activity_window", "activity_type", "subject_key", "occurred_at"),
    )
