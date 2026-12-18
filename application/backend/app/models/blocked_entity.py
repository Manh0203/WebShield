from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    Integer,
    String,
    DateTime,
    Text,
    CheckConstraint,
    Index
)

from app.database.connection import Base


class BlockedEntity(Base):
    __tablename__ = "blocked_entities"

    id = Column(Integer, primary_key=True)

    target_type = Column(
        String(10),
        nullable=False
    )

    target = Column(
        String(100),
        nullable=False
    )

    reason = Column(
        Text,
        nullable=False
    )

    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    expires_at = Column(
        DateTime(timezone=True),
        nullable=False,
        index=True
    )

    created_by = Column(
        String(50),
        nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "target_type IN ('ip', 'user')",
            name="check_block_target_type"
        ),
        CheckConstraint(
            "expires_at > created_at",
            name="check_block_expiration"
        ),
        Index(
            "ix_block_target",
            "target_type",
            "target"
        ),
    )