from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Job
from app.queue.factory import get_queue_adapter
from app.schemas import DemoRunRequest, JobOut
from app.services.demo_service import start_flagship_demo

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/run", response_model=JobOut)
def run_flagship_demo(payload: DemoRunRequest = DemoRunRequest(), db: Session = Depends(get_db)) -> Job:
    from app.services.worker_service import restore_timed_workers

    restore_timed_workers(db, get_queue_adapter())
    return start_flagship_demo(db=db, queue=get_queue_adapter(), req=payload)


@router.get("/latest", response_model=JobOut | None)
def get_latest_demo(db: Session = Depends(get_db)) -> Job | None:
    return db.scalar(select(Job).where(Job.is_demo.is_(True)).order_by(desc(Job.created_at)).limit(1))
