from sqlalchemy import (
    Column,
    Integer,
    String,
    CheckConstraint
)

from app.database.connection import Base


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True)

    code = Column(
        String(20),
        unique=True,
        nullable=False
    )

    name = Column(String(150), nullable=False)

    credits = Column(Integer, nullable=False)

    capacity = Column(Integer, nullable=False)

    registered = Column(
        Integer,
        default=0,
        nullable=False
    )

    schedule = Column(String(150), nullable=False)

    __table_args__ = (
        CheckConstraint(
            "credits > 0",
            name="check_course_credits"
        ),
        CheckConstraint(
            "capacity > 0",
            name="check_course_capacity"
        ),
        CheckConstraint(
            "registered >= 0 AND registered <= capacity",
            name="check_course_registered"
        ),
    )