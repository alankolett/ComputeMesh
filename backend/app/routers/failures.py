from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import FailureEvent
from app.schemas import FailureEventOut

router = APIRouter(prefix="/api/failures", tags=["failures"])


@router.get("", response_model=list[FailureEventOut])
def list_failures(
    event_type: str | None = Query(default=None),
    worker_name: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[FailureEvent]:
    stmt = select(FailureEvent).order_by(desc(FailureEvent.created_at)).limit(limit)
    if event_type:
        stmt = stmt.where(FailureEvent.event_type == event_type)
    if worker_name:
        stmt = stmt.where(FailureEvent.worker_name == worker_name)
    return list(db.scalars(stmt).all())
