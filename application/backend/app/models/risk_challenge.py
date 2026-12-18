from datetime import datetime

from sqlalchemy import Column, DateTime, String

from app.database.connection import Base


class RiskChallenge(Base):
    """Short-lived verified challenge grant, shared across backend workers."""

    __tablename__ = "risk_challenges"

    subject_key = Column(String(160), primary_key=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
