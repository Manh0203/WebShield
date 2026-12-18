from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    DATABASE_URL: str | None = None
    POSTGRES_HOST: str = "db"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str | None = None
    POSTGRES_USER: str | None = None
    POSTGRES_PASSWORD: str | None = None
    SECRET_KEY: str
    GATEWAY_KEY: str
    TRUSTED_GATEWAY_HOST: str = ""
    ENABLE_DOCS: bool = True
    AUTO_SEED: bool = True
    SECURITY_EVENT_RETENTION_DAYS: int = Field(default=30, ge=1, le=3650)

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
