"""Check two simultaneous registrations on a disposable PostgreSQL schema."""
from concurrent.futures import ThreadPoolExecutor
from secrets import token_hex
from threading import Barrier
from types import SimpleNamespace

from fastapi import Request, Response
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.api.courses import register_course
from app.core.config import settings
from app.database.connection import Base, engine as source
from app.models import Course, Registration, User, WaitlistEntry
from app.schemas.api import RegistrationCreateRequest


def main():
    if not settings.AUTO_SEED or source.dialect.name != "postgresql":
        raise SystemExit("Requires demo PostgreSQL")
    url = source.url
    schema = "test_seat_" + token_hex(12)
    control = create_engine(url)
    with control.begin() as conn:
        conn.execute(CreateSchema(schema))
    try:
        engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
        SessionLocal = sessionmaker(engine)
        with engine.connect() as conn:
            if conn.exec_driver_sql("SHOW search_path").scalar_one() != schema:
                raise RuntimeError("Sai schema kiểm thử")
        Base.metadata.create_all(engine)
        try:
            with SessionLocal.begin() as db:
                db.add_all([User(username=name, full_name=name, role="student",
                                 password_hash="disabled") for name in ("test_a", "test_b")])
                db.add(Course(code="TEST", name="Test", capacity=1, registered=0,
                              credits=3, schedule="Test"))
            with SessionLocal() as db:
                students = db.scalars(select(User)).all()
                course_id = db.scalar(select(Course.id))
            gate = Barrier(2, timeout=10)

            def submit(student):
                with SessionLocal() as db:
                    gate.wait()
                    request = Request({"type": "http", "headers": [(b"user-agent", b"Browser")]})
                    response = Response(status_code=201)
                    register_course(
                        RegistrationCreateRequest(course_id=course_id), request, response,
                        (student, SimpleNamespace(id=student.id), "192.0.2.3"), db,
                    )
                    return response.status_code

            with ThreadPoolExecutor(max_workers=2) as pool:
                outcomes = sorted(pool.map(submit, students))
            with SessionLocal() as db:
                seats = db.get(Course, course_id).registered
                rows = db.scalar(select(func.count()).select_from(Registration))
                waiting = db.scalar(select(func.count()).select_from(WaitlistEntry))
            print(outcomes, "registered =", seats, "registrations =", rows)
            if outcomes != [201, 202] or waiting != 1 or seats != 1 or rows != 1:
                raise RuntimeError("Sai kết quả đăng ký")
        finally:
            engine.dispose()
    finally:
        with control.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))
        control.dispose()
    print("OK")


if __name__ == "__main__":
    main()
