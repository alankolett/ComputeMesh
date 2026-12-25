from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.adapters.lambda_adapter import AWSLambdaAdapter
from app.database import get_db
from app.models import (
    BlockchainTransaction,
    FailureEvent,
    Job,
    Result,
    Task,
    VerificationRecord,
    Worker,
)
from app.queue.factory import get_queue_adapter
from app.schemas import FailureEventOut, JobOut, WorkerOut
from app.services.blockchain_service import blockchain_service
from app.services.events import broadcaster

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/overview")
def dashboard_overview(db: Session = Depends(get_db)) -> dict:
    workers = db.scalars(select(Worker).order_by(Worker.name)).all()
    online_workers = sum(1 for w in workers if w.status == "online")
    degraded_workers = sum(1 for w in workers if w.status == "degraded")
    offline_workers = sum(1 for w in workers if w.status == "offline")

    total_jobs = db.scalar(select(func.count(Job.id))) or 0
    active_jobs = db.scalar(select(func.count(Job.id)).where(Job.status.in_(["queued", "running", "verifying"]))) or 0
    completed_jobs = db.scalar(select(func.count(Job.id)).where(Job.status == "completed")) or 0

    total_tasks = db.scalar(select(func.count(Task.id))) or 0
    completed_tasks = db.scalar(select(func.count(Task.id)).where(Task.status == "completed")) or 0
    running_tasks = db.scalar(select(func.count(Task.id)).where(Task.status == "running")) or 0
    queued_tasks = db.scalar(select(func.count(Task.id)).where(Task.status.in_(["queued", "retrying"]))) or 0
    failed_tasks = db.scalar(select(func.count(Task.id)).where(Task.status == "failed")) or 0

    retried_tasks = db.scalar(select(func.coalesce(func.sum(Job.retried_tasks), 0))) or 0
    simulated_credits = db.scalar(select(func.coalesce(func.sum(Job.simulated_credits), 0))) or 0

    verified_count = db.scalar(
        select(func.count(VerificationRecord.id)).where(
            VerificationRecord.status.in_(["matched", "reverified_match"])
        )
    ) or 0
    mismatch_count = db.scalar(
        select(func.count(VerificationRecord.id)).where(
            VerificationRecord.status.in_(["mismatch", "reverified_failed"])
        )
    ) or 0
    duplicate_rejected = db.scalar(
        select(func.count(Result.id)).where(Result.status.in_(["duplicate_rejected", "stale_rejected"]))
    ) or 0
    on_chain_records = db.scalar(
        select(func.count(BlockchainTransaction.id)).where(BlockchainTransaction.status == "confirmed")
    ) or 0

    avg_task_ms = db.scalar(select(func.avg(Task.execution_duration_ms)).where(Task.status == "completed")) or 0.0

    recent_jobs = db.scalars(select(Job).order_by(desc(Job.created_at)).limit(6)).all()
    recent_failures = db.scalars(select(FailureEvent).order_by(desc(FailureEvent.created_at)).limit(12)).all()

    return {
        "metrics": {
            "total_workers": len(workers),
            "online_workers": online_workers,
            "degraded_workers": degraded_workers,
            "offline_workers": offline_workers,
            "total_jobs": int(total_jobs),
            "active_jobs": int(active_jobs),
            "completed_jobs": int(completed_jobs),
            "total_tasks": int(total_tasks),
            "completed_tasks": int(completed_tasks),
            "running_tasks": int(running_tasks),
            "queued_tasks": int(queued_tasks),
            "failed_tasks": int(failed_tasks),
            "retried_tasks": int(retried_tasks),
            "simulated_credits": int(simulated_credits),
            "verified_count": int(verified_count),
            "mismatch_count": int(mismatch_count),
            "duplicate_rejected": int(duplicate_rejected),
            "on_chain_records": int(on_chain_records),
            "avg_task_ms": round(float(avg_task_ms), 2),
        },
        "workers": [WorkerOut.model_validate(w).model_dump(mode="json") for w in workers],
        "recent_jobs": [JobOut.model_validate(j).model_dump(mode="json") for j in recent_jobs],
        "recent_failures": [FailureEventOut.model_validate(f).model_dump(mode="json") for f in recent_failures],
        "queue": get_queue_adapter().get_stats(),
        "blockchain": blockchain_service.get_status(),
        "aws_lambda": AWSLambdaAdapter().status(),
        "recent_events": broadcaster.recent_events(25),
    }
