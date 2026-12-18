from sqlalchemy import create_engine
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


def _build_database_url():
    if settings.POSTGRES_DB and settings.POSTGRES_USER and settings.POSTGRES_PASSWORD is not None:
        return URL.create(
            drivername="postgresql+psycopg",
            username=settings.POSTGRES_USER,
            password=settings.POSTGRES_PASSWORD,
            host=settings.POSTGRES_HOST,
            port=settings.POSTGRES_PORT,
            database=settings.POSTGRES_DB,
        )
    if settings.DATABASE_URL:
        return settings.DATABASE_URL
    raise RuntimeError("Either DATABASE_URL or POSTGRES_DB/POSTGRES_USER/POSTGRES_PASSWORD must be configured.")


engine = create_engine(
    _build_database_url(),
    pool_pre_ping=True,
)


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
