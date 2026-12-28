from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import FailureEvent, Job, Result, Task, VerificationRecord, Worker
from app.queue.base import QueueAdapter
from app.schemas import TaskClaimRequest, TaskFailRequest, TaskResultRequest
from app.security import APPROVED_TASK_TYPES, compute_attempt_token, compute_job_output_hash
from app.services.blockchain_service import blockchain_service
from app.services.events import broadcaster
from app.services.verification_service import evaluate_verification_result, schedule_task_verification

logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def sync_job_counters(db: Session, job: Job) -> None:
    db.flush()
    rows = db.execute(
        select(Task.status, func.count(Task.id)).where(Task.job_id == job.id).group_by(Task.status)
    ).all()
    counts = {status: int(cnt) for status, cnt in rows}
    job.queued_tasks = counts.get("queued", 0) + counts.get("retrying", 0)
    job.running_tasks = counts.get("running", 0)
    job.completed_tasks = counts.get("completed", 0)
    job.failed_tasks = counts.get("failed", 0)


def claim_task(db: Session, req: TaskClaimRequest) -> dict[str, Any]:
    task = db.get(Task, req.task_id)
    if not task:
        return {"accepted": False, "reason": "task_not_found"}

    # Serialize counters for this job and re-read the task after any lock wait.
    job = db.get(Job, task.job_id, with_for_update=True, populate_existing=True)
    db.refresh(task)
    if not job or job.status == "cancelled":
        return {"accepted": False, "reason": "job_cancelled"}

    worker = db.get(Worker, req.worker_id)
    if not worker or worker.simulated_disconnect:
        return {"accepted": False, "reason": "worker_offline_or_disconnected"}

    # Verification runs do not mutate primary task state.
    if req.is_verification:
        return {
            "accepted": True,
            "is_verification": True,
            "attempt_token": compute_attempt_token(task.id, task.attempt_count + 99),
            "task_id": task.id,
        }

    # Prevent duplicate execution of already-completed or cancelled tasks.
    if task.status in ("completed", "cancelled", "failed"):
        return {"accepted": False, "reason": f"task_already_{task.status}"}

    now = utcnow()
    task.status = "running"
    task.assigned_worker_id = worker.id
    task.attempt_count += 1
    task.started_at = task.started_at or now
    token = compute_attempt_token(task.id, task.attempt_count)
    task.current_attempt_token = token

    if job.status == "queued":
        job.status = "running"
        job.started_at = job.started_at or now

    sync_job_counters(db, job)
    db.commit()

    broadcaster.publish(
        "task_started",
        {
            "job_id": job.id,
            "task_id": task.id,
            "task_index": task.task_index,
            "worker_id": worker.id,
            "worker_name": worker.name,
            "attempt": task.attempt_count,
            "task_type": task.task_type,
        },
    )
    return {
        "accepted": True,
        "attempt_token": token,
        "attempt_number": task.attempt_count,
        "task_id": task.id,
    }


def submit_task_result(
    db: Session,
    queue: QueueAdapter,
    task_id: str,
    req: TaskResultRequest,
) -> dict[str, Any]:
    task = db.get(Task, task_id)
    if not task:
        return {"accepted": False, "status": "task_not_found"}

    # Serialize counters for this job and re-read the task after any lock wait.
    job = db.get(Job, task.job_id, with_for_update=True, populate_existing=True)
    db.refresh(task)
    if not job:
        return {"accepted": False, "status": "job_not_found"}

    worker = db.get(Worker, req.worker_id)
    worker_name = worker.name if worker else req.worker_name

    # Handle independent dual-worker verification / re-verification submissions.
    if req.submission_role in ("verification", "re_verification"):
        record = db.get(VerificationRecord, req.verification_record_id) if req.verification_record_id else None
        if not record:
            return {"accepted": False, "status": "verification_record_not_found"}
        result_row = Result(
            task_id=task.id,
            job_id=job.id,
            worker_id=req.worker_id if worker else None,
            worker_name=worker_name,
            submission_role=req.submission_role,
            status="tampered" if req.was_tampered else "accepted",
            attempt_number=task.attempt_count,
            attempt_token=req.attempt_token,
            output_hash=req.output_hash.lower(),
            execution_duration_ms=req.execution_duration_ms,
            output_size_bytes=req.output_size_bytes,
            preview_png_b64=req.preview_png_b64,
            output_metadata=req.output_metadata,
            was_tampered=req.was_tampered,
        )
        db.add(result_row)
        db.commit()

        if worker:
            updated_record = evaluate_verification_result(
                db=db,
                queue=queue,
                record=record,
                task=task,
                job=job,
                worker=worker,
                output_hash=req.output_hash.lower(),
                is_reverification=(req.submission_role == "re_verification"),
            )
            _try_finalize_job(db, job)
            return {
                "accepted": True,
                "status": updated_record.status,
                "verification_id": updated_record.id,
                "hash_match": updated_record.hash_match,
            }
        return {"accepted": False, "status": "worker_not_found"}

    # Primary result submission: strictly prevent duplicate or replayed completions!
    if job.status == "cancelled":
        return {"accepted": False, "status": "job_cancelled"}

    if task.status == "completed":
        dup_row = Result(
            task_id=task.id,
            job_id=job.id,
            worker_id=req.worker_id if worker else None,
            worker_name=worker_name,
            submission_role="primary",
            status="duplicate_rejected",
            attempt_number=task.attempt_count,
            attempt_token=req.attempt_token,
            output_hash=req.output_hash.lower(),
            execution_duration_ms=req.execution_duration_ms,
            output_size_bytes=req.output_size_bytes,
            output_metadata=req.output_metadata,
            was_tampered=req.was_tampered,
        )
        db.add(dup_row)
        db.add(
            FailureEvent(
                worker_id=req.worker_id if worker else None,
                worker_name=worker_name,
                job_id=job.id,
                task_id=task.id,
                event_type="duplicate_rejected",
                severity="warning",
                message=(
                    f"Duplicate completion rejected for task #{task.task_index} from {worker_name}. "
                    "No duplicate credit awarded."
                ),
                details={"submitted_hash": req.output_hash.lower(), "canonical_hash": task.canonical_hash},
            )
        )
        db.commit()
        broadcaster.publish(
            "duplicate_rejected",
            {"job_id": job.id, "task_id": task.id, "task_index": task.task_index, "worker_name": worker_name},
        )
        return {"accepted": False, "status": "duplicate_rejected", "reason": "task_already_completed"}

    # Reject stale attempt tokens from a worker that was replaced after heartbeat timeout.
    if task.current_attempt_token and req.attempt_token and req.attempt_token != task.current_attempt_token:
        stale_row = Result(
            task_id=task.id,
            job_id=job.id,
            worker_id=req.worker_id if worker else None,
            worker_name=worker_name,
            submission_role="primary",
            status="stale_rejected",
            attempt_number=task.attempt_count,
            attempt_token=req.attempt_token,
            output_hash=req.output_hash.lower(),
            execution_duration_ms=req.execution_duration_ms,
            output_size_bytes=req.output_size_bytes,
            output_metadata=req.output_metadata,
            was_tampered=req.was_tampered,
        )
        db.add(stale_row)
        db.add(
            FailureEvent(
                worker_id=req.worker_id if worker else None,
                worker_name=worker_name,
                job_id=job.id,
                task_id=task.id,
                event_type="stale_attempt_rejected",
                severity="warning",
                message=f"Stale attempt submission rejected for task #{task.task_index} from {worker_name}.",
                details={"worker_name": worker_name},
            )
        )
        db.commit()
        return {"accepted": False, "status": "stale_rejected", "reason": "attempt_token_mismatch"}

    # Accept canonical primary completion
    now = utcnow()
    canonical_hash = req.output_hash.lower()
    task.status = "completed"
    task.canonical_hash = canonical_hash
    task.execution_duration_ms = round(req.execution_duration_ms, 2)
    task.completed_at = now
    task.error_message = None

    accepted_row = Result(
        task_id=task.id,
        job_id=job.id,
        worker_id=req.worker_id if worker else None,
        worker_name=worker_name,
        submission_role="primary",
        status="accepted",
        attempt_number=task.attempt_count,
        attempt_token=req.attempt_token,
        output_hash=canonical_hash,
        execution_duration_ms=req.execution_duration_ms,
        output_size_bytes=req.output_size_bytes,
        # Keep DB compact: save preview PNG on first 12 tasks + verified tasks + every 10th task.
        preview_png_b64=(
            req.preview_png_b64
            if (task.task_index < 12 or task.requires_verification or task.task_index % 10 == 0)
            else None
        ),
        output_metadata=req.output_metadata,
        was_tampered=req.was_tampered,
    )
    db.add(accepted_row)

    if worker:
        worker.completed_tasks += 1

    sync_job_counters(db, job)
    credit_unit = APPROVED_TASK_TYPES.get(task.task_type, {}).get(
        "simulated_credits", get_settings().simulated_credit_rate_per_task
    )
    job.simulated_credits = job.completed_tasks * credit_unit
    db.commit()

    broadcaster.publish(
        "task_completed",
        {
            "job_id": job.id,
            "task_id": task.id,
            "task_index": task.task_index,
            "worker_id": req.worker_id,
            "worker_name": worker_name,
            "canonical_hash": canonical_hash,
            "duration_ms": task.execution_duration_ms,
            "job_completed": job.completed_tasks,
            "job_total": job.total_tasks,
        },
    )

    # Trigger independent verification if this task was sampled.
    if task.requires_verification and task.verification_status == "none":
        schedule_task_verification(
            db=db,
            queue=queue,
            task=task,
            primary_worker_name=worker_name,
            primary_worker_id=req.worker_id if worker else None,
            primary_hash=canonical_hash,
        )

    # Notify demo orchestrator if applicable
    if job.is_demo:
        from app.services.demo_service import on_demo_progress

        on_demo_progress(db, queue, job)

    _try_finalize_job(db, job)
    return {"accepted": True, "status": "accepted", "canonical_hash": canonical_hash}


def fail_task_attempt(db: Session, queue: QueueAdapter, task_id: str, req: TaskFailRequest) -> dict[str, Any]:
    task = db.get(Task, task_id)
    if not task:
        return {"accepted": False, "status": "task_not_found"}
    # Serialize counters for this job and re-read the task after any lock wait.
    job = db.get(Job, task.job_id, with_for_update=True, populate_existing=True)
    db.refresh(task)
    worker = db.get(Worker, req.worker_id)
    if worker:
        worker.failed_tasks += 1

    if not job or job.status == "cancelled" or task.status == "completed":
        db.commit()
        return {"accepted": False, "status": "ignored"}

    from app.services.worker_service import _requeue_or_fail_task

    settings = get_settings()
    requeued, failed = _requeue_or_fail_task(db, queue, task, worker, settings.retry_backoff_base_seconds)
    db.commit()
    if failed:
        _try_finalize_job(db, job)
    return {"accepted": True, "requeued": bool(requeued), "failed": bool(failed)}


def _try_finalize_job(db: Session, job: Job) -> None:
    db.refresh(job, with_for_update=True)
    sync_job_counters(db, job)
    if job.status in ("completed", "cancelled", "failed"):
        return

    if job.completed_tasks + job.failed_tasks < job.total_tasks:
        return

    # Check if any sampled verifications are still pending
    # A primary result can commit just before its sampling record is created.
    if db.scalar(select(Task.id).where(
        Task.job_id == job.id, Task.status == "completed",
        Task.requires_verification.is_(True), Task.verification_status == "none",
    ).limit(1)):
        return
    pending_verifications = db.scalar(
        select(func.count(VerificationRecord.id)).where(
            VerificationRecord.job_id == job.id,
            VerificationRecord.status == "pending",
        )
    ) or 0
    if pending_verifications > 0:
        if job.status != "verifying":
            job.status = "verifying"
            db.commit()
            broadcaster.publish(
                "job_updated",
                {"job_id": job.id, "status": "verifying", "pending_verifications": pending_verifications},
            )
        return

    # Finalize job hash and simulated credits deterministically
    completed_rows = db.execute(
        select(Task.task_index, Task.canonical_hash).where(
            Task.job_id == job.id,
            Task.status == "completed",
            Task.canonical_hash.is_not(None),
        )
    ).all()
    if completed_rows:
        job.final_output_hash = compute_job_output_hash([(idx, h) for idx, h in completed_rows])

    credit_unit = APPROVED_TASK_TYPES.get(job.task_type, {}).get(
        "simulated_credits", get_settings().simulated_credit_rate_per_task
    )
    job.simulated_credits = job.completed_tasks * credit_unit
    job.status = "completed" if job.failed_tasks == 0 else "failed"
    job.completed_at = utcnow()
    if job.is_demo and job.demo_state:
        state = dict(job.demo_state)
        state["phase"] = "completed"
        state["completed_at"] = job.completed_at.isoformat()
        job.demo_state = state
    db.commit()

    broadcaster.publish(
        "job_completed",
        {
            "job_id": job.id,
            "status": job.status,
            "completed_tasks": job.completed_tasks,
            "failed_tasks": job.failed_tasks,
            "retried_tasks": job.retried_tasks,
            "verified_tasks": job.verified_tasks,
            "simulated_credits": job.simulated_credits,
            "final_output_hash": job.final_output_hash,
        },
    )

    if job.status == "completed" and job.final_output_hash:
        tx = blockchain_service.record_job_completion(db, job)
        if tx and job.is_demo and job.demo_state:
            state = dict(job.demo_state)
            state["blockchain_tx_hash"] = tx.tx_hash
            job.demo_state = state
            db.commit()
