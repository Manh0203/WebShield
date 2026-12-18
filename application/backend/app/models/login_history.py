from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    ForeignKey
)

from app.database.connection import Base


class LoginHistory(Base):
    __tablename__ = "login_history"

    id = Column(Integer, primary_key=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=True,
        index=True
    )

    username = Column(
        String(50),
        nullable=False,
        index=True
    )

    ip = Column(
        String(45),
        nullable=False,
        index=True
    )

    browser = Column(String(100))

    os = Column(String(100))

    user_agent = Column(String(512))

    success = Column(
        Boolean,
        nullable=False
    )

    is_new_device = Column(
        Boolean,
        default=False,
        nullable=False
    )

    time = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True
    )