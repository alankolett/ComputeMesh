from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Worker
from app.queue.factory import get_queue_adapter
from app.schemas import (
    SimulateDisconnectRequest,
    WorkerHeartbeatRequest,
    WorkerOut,
    WorkerRegisterRequest,
)
from app.security import verify_worker_secret
from app.services.worker_service import (
    reconnect_worker,
    record_heartbeat,
    register_worker,
    simulate_worker_disconnect,
)

router = APIRouter(prefix="/api/workers", tags=["workers"])


@router.get("", response_model=list[WorkerOut])
def list_workers(db: Session = Depends(get_db)) -> list[Worker]:
    from app.services.worker_service import restore_timed_workers

    restore_timed_workers(db, get_queue_adapter())
    return list(db.scalars(select(Worker).order_by(Worker.name)).all())


@router.post("/register", response_model=WorkerOut, dependencies=[Depends(verify_worker_secret)])
def register_worker_endpoint(payload: WorkerRegisterRequest, db: Session = Depends(get_db)) -> Worker:
    return register_worker(db=db, payload=payload)


@router.post("/{worker_id}/heartbeat", response_model=WorkerOut, dependencies=[Depends(verify_worker_secret)])
def heartbeat_endpoint(
    worker_id: str,
    payload: WorkerHeartbeatRequest,
    db: Session = Depends(get_db),
) -> Worker:
    worker = record_heartbeat(db=db, worker_id=worker_id, payload=payload)
    if not worker:
        raise HTTPException(status_code=404, detail="Worker not found")
    return worker


@router.post("/{worker_id}/simulate-disconnect", response_model=WorkerOut)
def disconnect_worker_endpoint(
    worker_id: str,
    payload: SimulateDisconnectRequest,
    db: Session = Depends(get_db),
) -> Worker:
    worker = simulate_worker_disconnect(
        db=db,
        queue=get_queue_adapter(),
        worker_id=worker_id,
        duration_seconds=payload.duration_seconds,
        reason=payload.reason,
    )
    if not worker:
        raise HTTPException(status_code=404, detail="Worker not found")
    return worker


@router.post("/{worker_id}/reconnect", response_model=WorkerOut)
def reconnect_worker_endpoint(worker_id: str, db: Session = Depends(get_db)) -> Worker:
    worker = reconnect_worker(db=db, queue=get_queue_adapter(), worker_id=worker_id)
    if not worker:
        raise HTTPException(status_code=404, detail="Worker not found")
    return worker
