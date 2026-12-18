import hmac

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.connection import get_db
from app.schemas.api import GatewayEventBatchRequest, GatewayEventRequest
from app.services.risk_engine import ingest_gateway_event_record

router = APIRouter(prefix="/internal", include_in_schema=False, tags=["Internal Gateway"])


def _verify_gateway_key(x_gateway_key: str = Header(default="")) -> None:
    if not x_gateway_key or not hmac.compare_digest(x_gateway_key.encode(), settings.GATEWAY_KEY.encode()):
        raise HTTPException(
            status_code=401,
            detail={"error": "UNAUTHORIZED", "message": "Invalid gateway key"},
        )


@router.post("/events", status_code=202)
def ingest_event(
    event: GatewayEventRequest,
    _: None = Depends(_verify_gateway_key),
    db: Session = Depends(get_db),
):
    row = ingest_gateway_event_record(db, event)
    return {"id": row.id}


@router.post("/events/batch", status_code=202)
def ingest_events_batch(
    batch: GatewayEventBatchRequest,
    _: None = Depends(_verify_gateway_key),
    db: Session = Depends(get_db),
):
    accepted = 0
    for item in batch.events:
        ingest_gateway_event_record(db, item)
        accepted += 1
    return {"accepted": accepted}
