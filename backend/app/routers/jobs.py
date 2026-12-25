from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BlockchainTransaction, FailureEvent, Job, Task, VerificationRecord
from app.queue.factory import get_queue_adapter
from app.schemas import (
    BlockchainTxOut,
    FailureEventOut,
    JobCreateRequest,
    JobOut,
    TaskOut,
    VerificationRecordOut,
)
from app.services.job_service import build_execution_report, cancel_job, create_job

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("", response_model=list[JobOut])
def list_jobs(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[Job]:
    stmt = select(Job).order_by(desc(Job.created_at)).limit(limit)
    if status_filter:
        stmt = stmt.where(Job.status == status_filter)
    return list(db.scalars(stmt).all())


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def submit_job(payload: JobCreateRequest, db: Session = Depends(get_db)) -> Job:
    queue = get_queue_adapter()
    return create_job(db=db, queue=queue, req=payload)


@router.get("/{job_id}")
def get_job_detail(job_id: str, db: Session = Depends(get_db)) -> dict:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    tasks = db.scalars(select(Task).where(Task.job_id == job_id).order_by(Task.task_index)).all()
    failures = db.scalars(
        select(FailureEvent).where(FailureEvent.job_id == job_id).order_by(desc(FailureEvent.created_at)).limit(50)
    ).all()
    verifications = db.scalars(
        select(VerificationRecord)
        .where(VerificationRecord.job_id == job_id)
        .order_by(desc(VerificationRecord.created_at))
    ).all()
    tx = db.scalar(select(BlockchainTransaction).where(BlockchainTransaction.job_id == job_id))

    return {
        "job": JobOut.model_validate(job).model_dump(mode="json"),
        "tasks": [TaskOut.model_validate(t).model_dump(mode="json") for t in tasks],
        "failure_events": [FailureEventOut.model_validate(f).model_dump(mode="json") for f in failures],
        "verifications": [VerificationRecordOut.model_validate(v).model_dump(mode="json") for v in verifications],
        "blockchain_tx": BlockchainTxOut.model_validate(tx).model_dump(mode="json") if tx else None,
    }


@router.post("/{job_id}/cancel", response_model=JobOut)
def cancel_job_endpoint(job_id: str, db: Session = Depends(get_db)) -> Job:
    job = cancel_job(db=db, queue=get_queue_adapter(), job_id=job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.get("/{job_id}/report")
def download_job_report(job_id: str, db: Session = Depends(get_db)) -> JSONResponse:
    report = build_execution_report(db=db, job_id=job_id)
    if not report:
        raise HTTPException(status_code=404, detail="Job not found")
    return JSONResponse(
        content=report,
        headers={"Content-Disposition": f'attachment; filename="computemesh-report-{job_id[:8]}.json"'},
    )
