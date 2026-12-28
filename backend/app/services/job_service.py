from __future__ import annotations

import math
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    BlockchainTransaction,
    FailureEvent,
    Job,
    Task,
    VerificationRecord,
)
from app.queue.base import QueueAdapter
from app.schemas import JobCreateRequest
from app.security import sanitize_task_parameters, validate_task_type
from app.services.events import broadcaster


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def create_job(
    db: Session,
    queue: QueueAdapter,
    req: JobCreateRequest,
    owner_id: str | None = None,
    is_demo: bool = False,
    demo_state: dict[str, Any] | None = None,
) -> Job:
    if queue.name == "vercel-worker":
        from fastapi import HTTPException
        from app.models import Worker
        from app.services.worker_service import restore_timed_workers

        restore_timed_workers(db, queue)
        available = db.scalars(select(Worker.id).where(
            Worker.status == "online", Worker.simulated_disconnect.is_(False)
        )).all()
        if len(available) < (2 if is_demo else 1):
            raise HTTPException(409, "Reconnect workers in Failure Lab before starting this job.")
    settings = get_settings()
    task_type = validate_task_type(req.task_type)
    clean_params = sanitize_task_parameters(task_type, req.parameters)
    seed = req.seed or f"cm-{uuid.uuid4().hex[:12]}"

    job = Job(
        owner_id=owner_id,
        title=req.title.strip(),
        description=req.description.strip(),
        task_type=task_type,
        status="queued",
        total_tasks=req.total_tasks,
        chunk_size=req.chunk_size,
        queued_tasks=req.total_tasks,
        running_tasks=0,
        completed_tasks=0,
        failed_tasks=0,
        retried_tasks=0,
        verification_sample_rate=req.verification_sample_rate,
        queue_backend=queue.name,
        image_width=req.image_width,
        image_height=req.image_height,
        parameters=clean_params,
        seed=seed,
        is_demo=is_demo,
        demo_state=demo_state,
    )
    db.add(job)
    db.flush()

    # Deterministic verification sampling across the job
    sample_count = int(math.ceil(req.total_tasks * req.verification_sample_rate)) if req.verification_sample_rate > 0 else 0
    if sample_count > 0:
        step = max(1, req.total_tasks // sample_count)
        sampled_indices = {min(req.total_tasks - 1, i * step) for i in range(sample_count)}
    else:
        sampled_indices = set()

    tasks: list[Task] = []
    for idx in range(req.total_tasks):
        chunk_idx = idx // req.chunk_size
        payload = {
            "seed": seed,
            "task_index": idx,
            "total_tasks": req.total_tasks,
            "width": req.image_width,
            "height": req.image_height,
            "parameters": clean_params,
            "is_demo": is_demo,
        }
        task = Task(
            job_id=job.id,
            task_index=idx,
            chunk_index=chunk_idx,
            task_type=task_type,
            status="queued",
            payload=payload,
            max_retries=settings.max_task_retries,
            # Save RQ identities before publishing. A later batch UPDATE would
            # lock tasks already being claimed by concurrent PostgreSQL workers.
            rq_job_id=uuid.uuid4().hex if queue.name == "redis" else None,
            requires_verification=(idx in sampled_indices),
            verification_status="none",
        )
        db.add(task)
        tasks.append(task)

    # CRITICAL: Commit all job and task rows to PostgreSQL BEFORE publishing to Redis/RQ
    # so fast workers never claim a task before its row is visible.
    db.commit()

    # Enqueue all chunks onto the shared queue (Redis+RQ or AWS SQS)
    for task in tasks:
        envelope = {
            "task_id": task.id,
            "job_id": job.id,
            "task_index": task.task_index,
            "task_type": task.task_type,
            "payload": task.payload,
            "attempt_number": 1,
            "is_verification": False,
            "is_reverification": False,
        }
        if task.rq_job_id:
            envelope["rq_job_id"] = task.rq_job_id
            queue.enqueue_task(envelope)
        else:
            task.rq_job_id = queue.enqueue_task(envelope)

    db.commit()
    db.refresh(job)

    broadcaster.publish(
        "job_created",
        {
            "job_id": job.id,
            "title": job.title,
            "task_type": job.task_type,
            "total_tasks": job.total_tasks,
            "queue_backend": job.queue_backend,
            "is_demo": job.is_demo,
        },
    )
    if is_demo and demo_state:
        broadcaster.publish("demo_started", {
            "job_id": job.id,
            "total_tasks": job.total_tasks,
            "target_worker_name": demo_state["target_worker_name"],
            "disconnect_after_tasks": demo_state["disconnect_after_tasks"],
            "active_workers": demo_state["active_workers_at_start"],
        })

    # In Vercel Services mode (no external Redis), execute immediately via the bound `worker` service.
    from app.queue.http_worker_adapter import drain_vercel_queue

    drain_vercel_queue(db, queue)
    db.refresh(job)

    return job


def cancel_job(db: Session, queue: QueueAdapter, job_id: str) -> Job | None:
    job = db.get(Job, job_id, with_for_update=True)
    if not job:
        return None
    if job.status in ("completed", "cancelled"):
        return job

    job.status = "cancelled"
    job.completed_at = utcnow()
    open_tasks = db.scalars(
        select(Task).where(Task.job_id == job.id, Task.status.in_(["queued", "running", "retrying"]))
    ).all()
    for t in open_tasks:
        queue.cancel_task(t.rq_job_id)
        t.status = "cancelled"
        t.current_attempt_token = None
    job.queued_tasks = 0
    job.running_tasks = 0
    db.commit()
    db.refresh(job)
    broadcaster.publish("job_cancelled", {"job_id": job.id, "title": job.title})
    return job


def build_execution_report(db: Session, job_id: str) -> dict[str, Any] | None:
    job = db.get(Job, job_id)
    if not job:
        return None
    tasks = db.scalars(select(Task).where(Task.job_id == job.id).order_by(Task.task_index)).all()
    failures = db.scalars(
        select(FailureEvent).where(FailureEvent.job_id == job.id).order_by(FailureEvent.created_at)
    ).all()
    verifications = db.scalars(
        select(VerificationRecord).where(VerificationRecord.job_id == job.id).order_by(VerificationRecord.created_at)
    ).all()
    tx = db.scalar(select(BlockchainTransaction).where(BlockchainTransaction.job_id == job.id))

    durations = [t.execution_duration_ms for t in tasks if t.execution_duration_ms is not None]
    total_wall_ms = None
    if job.started_at and job.completed_at:
        s = job.started_at if job.started_at.tzinfo else job.started_at.replace(tzinfo=timezone.utc)
        c = job.completed_at if job.completed_at.tzinfo else job.completed_at.replace(tzinfo=timezone.utc)
        total_wall_ms = round((c - s).total_seconds() * 1000, 2)

    worker_dist: dict[str, int] = {}
    for t in tasks:
        if t.assigned_worker and t.status == "completed":
            name = t.assigned_worker.name
            worker_dist[name] = worker_dist.get(name, 0) + 1

    return {
        "report_version": "1.0",
        "generated_at": utcnow().isoformat(),
        "job": {
            "id": job.id,
            "title": job.title,
            "task_type": job.task_type,
            "status": job.status,
            "total_tasks": job.total_tasks,
            "completed_tasks": job.completed_tasks,
            "failed_tasks": job.failed_tasks,
            "retried_tasks": job.retried_tasks,
            "verified_tasks": job.verified_tasks,
            "mismatch_count": job.mismatch_count,
            "simulated_credits": job.simulated_credits,
            "credits_disclaimer": "Simulated integer accounting units only; not real cryptocurrency.",
            "final_output_hash": job.final_output_hash,
            "queue_backend": job.queue_backend,
            "wall_clock_ms": total_wall_ms,
            "avg_task_ms": round(sum(durations) / len(durations), 2) if durations else 0.0,
            "worker_distribution": worker_dist,
            "created_at": job.created_at.isoformat(),
            "started_at": job.started_at.isoformat() if job.started_at else None,
            "completed_at": job.completed_at.isoformat() if job.completed_at else None,
        },
        "blockchain_record": (
            {
                "tx_hash": tx.tx_hash,
                "contract_address": tx.contract_address,
                "network": tx.network_name,
                "chain_id": tx.chain_id,
                "block_number": tx.block_number,
                "gas_used": tx.gas_used,
                "output_hash": tx.output_hash,
                "simulated_credits": tx.simulated_credits,
                "on_chain_timestamp": tx.on_chain_timestamp,
                "status": tx.status,
            }
            if tx
            else None
        ),
        "verifications": [
            {
                "task_id": v.task_id,
                "primary_worker": v.primary_worker_name,
                "primary_hash": v.primary_hash,
                "verifier_worker": v.verifier_worker_name,
                "verifier_hash": v.verifier_hash,
                "reverifier_worker": v.reverifier_worker_name,
                "status": v.status,
                "hash_match": v.hash_match,
            }
            for v in verifications
        ],
        "failure_and_recovery_events": [
            {
                "event_type": f.event_type,
                "severity": f.severity,
                "worker_name": f.worker_name,
                "message": f.message,
                "timestamp": f.created_at.isoformat(),
            }
            for f in failures
        ],
        "tasks": [
            {
                "task_index": t.task_index,
                "status": t.status,
                "worker": t.assigned_worker.name if t.assigned_worker else None,
                "attempt_count": t.attempt_count,
                "duration_ms": t.execution_duration_ms,
                "verification_status": t.verification_status,
                "canonical_hash": t.canonical_hash,
            }
            for t in tasks
        ],
    }


def list_recent_jobs(db: Session, limit: int = 50) -> list[Job]:
    return list(db.scalars(select(Job).order_by(desc(Job.created_at)).limit(limit)).all())
