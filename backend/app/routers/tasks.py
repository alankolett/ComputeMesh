from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Result, Task, VerificationRecord, Worker
from app.queue.factory import get_queue_adapter
from app.schemas import (
    ResultOut,
    TaskClaimRequest,
    TaskFailRequest,
    TaskOut,
    TaskResultRequest,
    VerificationRecordOut,
)
from app.security import verify_worker_secret
from app.services.task_service import claim_task, fail_task_attempt, submit_task_result

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("", response_model=list[TaskOut])
def list_tasks(
    job_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[Task]:
    stmt = select(Task).order_by(desc(Task.updated_at)).limit(limit)
    if job_id:
        stmt = stmt.where(Task.job_id == job_id).order_by(Task.task_index)
    if status_filter:
        stmt = stmt.where(Task.status == status_filter)
    return list(db.scalars(stmt).all())


@router.get("/{task_id}")
def get_task_detail(task_id: str, db: Session = Depends(get_db)) -> dict:
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    results = db.scalars(
        select(Result).where(Result.task_id == task_id).order_by(desc(Result.submitted_at))
    ).all()
    verifications = db.scalars(
        select(VerificationRecord)
        .where(VerificationRecord.task_id == task_id)
        .order_by(desc(VerificationRecord.created_at))
    ).all()
    worker = db.get(Worker, task.assigned_worker_id) if task.assigned_worker_id else None
    return {
        "task": TaskOut.model_validate(task).model_dump(mode="json"),
        "assigned_worker_name": worker.name if worker else None,
        "payload": task.payload,
        "results": [ResultOut.model_validate(r).model_dump(mode="json") for r in results],
        "verifications": [VerificationRecordOut.model_validate(v).model_dump(mode="json") for v in verifications],
    }


@router.post("/{task_id}/claim", dependencies=[Depends(verify_worker_secret)])
def claim_task_endpoint(task_id: str, payload: TaskClaimRequest, db: Session = Depends(get_db)) -> dict:
    payload.task_id = task_id
    return claim_task(db=db, req=payload)


@router.post("/{task_id}/result", dependencies=[Depends(verify_worker_secret)])
def submit_result_endpoint(task_id: str, payload: TaskResultRequest, db: Session = Depends(get_db)) -> dict:
    return submit_task_result(db=db, queue=get_queue_adapter(), task_id=task_id, req=payload)


@router.post("/{task_id}/fail", dependencies=[Depends(verify_worker_secret)])
def fail_task_endpoint(task_id: str, payload: TaskFailRequest, db: Session = Depends(get_db)) -> dict:
    return fail_task_attempt(db=db, queue=get_queue_adapter(), task_id=task_id, req=payload)
