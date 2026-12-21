from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=128)


class StudentSignupRequest(BaseModel):
    model_config = {"extra": "forbid"}
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=128)


class CourseCreateRequest(BaseModel):
    model_config = {"extra": "forbid"}
    code: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
    credits: int = Field(strict=True, gt=0, le=2147483647)
    capacity: int = Field(strict=True, gt=0, le=2147483647)
    schedule: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]


class RegistrationCreateRequest(BaseModel):
    model_config = {"extra": "forbid"}
    course_id: int = Field(strict=True, gt=0, le=2147483647)


class ChallengeVerifyRequest(BaseModel):
    selected_ids: list[int] = Field(default_factory=list)


class BlockCreateRequest(BaseModel):
    target_type: Literal["ip", "user"]
    target: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=1, max_length=500)
    duration_minutes: int = Field(default=30, ge=1, le=10080)


class SettingsUpdateRequest(BaseModel):
    rate_limit_per_minute: int = Field(ge=5, le=600)
    risk_threshold_delay: int = Field(ge=10, le=95)
    risk_threshold_challenge: int = Field(ge=20, le=98)
    risk_threshold_block: int = Field(ge=30, le=100)
    mode: Literal["detection_only", "blocking"]


class GatewayEventRequest(BaseModel):
    model_config = {"extra": "forbid"}
    timestamp: AwareDatetime
    protocol: str | None = Field(default=None, max_length=20)
    client_ip: str = Field(min_length=1, max_length=45)
    method: str = Field(min_length=1, max_length=20)
    path: str = Field(min_length=1, max_length=2048)
    status: int = Field(ge=100, le=599)
    action: Literal["allowed", "detected", "blocked"]
    risk_score: int | None = Field(default=None, ge=0, le=100)
    rule_id: str | None = Field(default=None, max_length=64)
    rule_msg: str | None = Field(default=None, max_length=2000)
    user_agent: str | None = Field(default=None, max_length=1024)
    request_id: str | None = Field(default=None, max_length=128)


class GatewayEventBatchRequest(BaseModel):
    events: list[GatewayEventRequest] = Field(max_length=100)
