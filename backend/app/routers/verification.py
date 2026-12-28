from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Task, VerificationRecord, Worker
from app.queue.factory import get_queue_adapter
from app.schemas import VerificationRecordOut, VerificationTriggerRequest
from app.services.verification_service import schedule_task_verification

router = APIRouter(prefix="/api/verification", tags=["verification"])


@router.get("")
def list_verifications(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=300),
    db: Session = Depends(get_db),
) -> dict:
    stmt = select(VerificationRecord).order_by(desc(VerificationRecord.created_at)).limit(limit)
    if status_filter:
        stmt = stmt.where(VerificationRecord.status == status_filter)
    records = db.scalars(stmt).all()

    matched = db.scalar(
        select(func.count(VerificationRecord.id)).where(VerificationRecord.status == "matched")
    ) or 0
    reverified = db.scalar(
        select(func.count(VerificationRecord.id)).where(VerificationRecord.status == "reverified_match")
    ) or 0
    mismatches = db.scalar(
        select(func.count(VerificationRecord.id)).where(
            VerificationRecord.status.in_(["mismatch", "reverified_failed"])
        )
    ) or 0
    pending = db.scalar(
        select(func.count(VerificationRecord.id)).where(VerificationRecord.status == "pending")
    ) or 0

    return {
        "summary": {
            "total": matched + reverified + mismatches + pending,
            "matched": int(matched),
            "reverified_match": int(reverified),
            "mismatch": int(mismatches),
            "pending": int(pending),
        },
        "records": [VerificationRecordOut.model_validate(r).model_dump(mode="json") for r in records],
    }


@router.post("/tasks/{task_id}/verify", response_model=VerificationRecordOut)
def trigger_task_verification(
    task_id: str,
    payload: VerificationTriggerRequest,
    db: Session = Depends(get_db),
) -> VerificationRecord:
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.status != "completed" or not task.canonical_hash:
        raise HTTPException(status_code=400, detail="Only completed tasks can be independently verified")
    worker = db.get(Worker, task.assigned_worker_id) if task.assigned_worker_id else None
    worker_name = worker.name if worker else "worker-unknown"

    record = schedule_task_verification(
        db=db,
        queue=get_queue_adapter(),
        task=task,
        primary_worker_name=worker_name,
        primary_worker_id=task.assigned_worker_id,
        primary_hash=task.canonical_hash,
        inject_tamper=payload.inject_tamper,
    )
    from app.queue.http_worker_adapter import drain_vercel_queue

    drain_vercel_queue(db, get_queue_adapter())
    db.refresh(record)
    return record
