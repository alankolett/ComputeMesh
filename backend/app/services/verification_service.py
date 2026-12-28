from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import FailureEvent, Job, Task, VerificationRecord, Worker
from app.queue.base import QueueAdapter
from app.services.events import broadcaster

logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def schedule_task_verification(
    db: Session,
    queue: QueueAdapter,
    task: Task,
    primary_worker_name: str,
    primary_worker_id: str | None,
    primary_hash: str,
    inject_tamper: bool = False,
    is_reverification: bool = False,
    existing_record: VerificationRecord | None = None,
    exclude_worker_names: list[str] | None = None,
) -> VerificationRecord:
    """Create or update a VerificationRecord and enqueue an independent worker run."""
    if existing_record is None:
        record = VerificationRecord(
            job_id=task.job_id,
            task_id=task.id,
            primary_worker_id=primary_worker_id,
            primary_worker_name=primary_worker_name,
            primary_hash=primary_hash,
            status="pending",
            tamper_injected=inject_tamper,
            notes="Queued for independent dual-worker deterministic verification.",
        )
        db.add(record)
        task.verification_status = "pending"
        db.flush()
    else:
        record = existing_record
        if inject_tamper:
            record.tamper_injected = True

    exclusions = list(exclude_worker_names or [])
    if primary_worker_name not in exclusions:
        exclusions.append(primary_worker_name)

    envelope = {
        "task_id": task.id,
        "job_id": task.job_id,
        "task_index": task.task_index,
        "task_type": task.task_type,
        "payload": task.payload,
        "attempt_number": task.attempt_count + (2 if is_reverification else 1),
        "is_verification": True,
        "is_reverification": is_reverification,
        "verification_record_id": record.id,
        "exclude_worker_names": exclusions,
        "inject_tamper": inject_tamper and not is_reverification,
    }
    # Fast RQ consumers must be able to read the verification record.
    db.commit()
    queue.enqueue_task(envelope)
    db.refresh(record)

    broadcaster.publish(
        "verification_queued",
        {
            "verification_id": record.id,
            "job_id": task.job_id,
            "task_id": task.id,
            "task_index": task.task_index,
            "is_reverification": is_reverification,
            "inject_tamper": inject_tamper,
        },
    )
    return record


def evaluate_verification_result(
    db: Session,
    queue: QueueAdapter,
    record: VerificationRecord,
    task: Task,
    job: Job,
    worker: Worker,
    output_hash: str,
    is_reverification: bool = False,
) -> VerificationRecord:
    """Compare independent worker SHA-256 hash against primary result and re-verify mismatches."""
    db.refresh(job, with_for_update=True)
    now = utcnow()
    if is_reverification:
        record.reverifier_worker_name = worker.name
        record.reverifier_hash = output_hash
        record.verified_at = now
        if output_hash == record.primary_hash:
            record.status = "reverified_match"
            record.hash_match = True
            record.notes = (
                f"Re-verification on {worker.name} matched primary hash from {record.primary_worker_name}. "
                f"Previous mismatch from {record.verifier_worker_name} isolated."
            )
            task.verification_status = "reverified"
            job.verified_tasks = _count_verified_tasks(db, job.id)
        else:
            record.status = "reverified_failed"
            record.hash_match = False
            record.notes = (
                f"Consensus conflict: primary ({record.primary_worker_name})={record.primary_hash[:12]}, "
                f"verifier ({record.verifier_worker_name})={str(record.verifier_hash)[:12]}, "
                f"re-verifier ({worker.name})={output_hash[:12]}."
            )
            task.verification_status = "mismatch"
        db.commit()
        db.refresh(record)
        broadcaster.publish(
            "verification_updated",
            {
                "verification_id": record.id,
                "job_id": job.id,
                "task_id": task.id,
                "status": record.status,
                "hash_match": record.hash_match,
                "reverifier_worker_name": worker.name,
            },
        )
        return record

    # First independent verification
    record.verifier_worker_id = worker.id
    record.verifier_worker_name = worker.name
    record.verifier_hash = output_hash
    record.verified_at = now

    if output_hash == record.primary_hash:
        record.status = "matched"
        record.hash_match = True
        record.notes = (
            f"Canonical SHA-256 matched between {record.primary_worker_name} and {worker.name}."
        )
        task.verification_status = "verified"
        job.verified_tasks = _count_verified_tasks(db, job.id)
        db.commit()
        db.refresh(record)
        broadcaster.publish(
            "verification_updated",
            {
                "verification_id": record.id,
                "job_id": job.id,
                "task_id": task.id,
                "status": "matched",
                "hash_match": True,
                "primary_worker_name": record.primary_worker_name,
                "verifier_worker_name": worker.name,
            },
        )
        return record

    # Hash mismatch detected -> flag and automatically trigger 3rd-worker re-verification!
    record.status = "mismatch"
    record.hash_match = False
    record.notes = (
        f"HASH MISMATCH detected! Primary ({record.primary_worker_name})={record.primary_hash[:12]} "
        f"!= Verifier ({worker.name})={output_hash[:12]}. Automatic re-verification dispatched."
    )
    task.verification_status = "mismatch"
    job.mismatch_count += 1

    db.add(
        FailureEvent(
            worker_id=worker.id,
            worker_name=worker.name,
            job_id=job.id,
            task_id=task.id,
            event_type="verification_mismatch",
            severity="error",
            message=(
                f"SHA-256 mismatch on task #{task.task_index}: {record.primary_worker_name} vs {worker.name}. "
                "Re-verification triggered."
            ),
            details={
                "verification_id": record.id,
                "primary_hash": record.primary_hash,
                "verifier_hash": output_hash,
                "tamper_injected": record.tamper_injected,
            },
        )
    )
    db.commit()

    broadcaster.publish(
        "verification_updated",
        {
            "verification_id": record.id,
            "job_id": job.id,
            "task_id": task.id,
            "status": "mismatch",
            "hash_match": False,
            "primary_worker_name": record.primary_worker_name,
            "verifier_worker_name": worker.name,
        },
    )

    # Dispatch clean 3rd-worker re-verification
    return schedule_task_verification(
        db=db,
        queue=queue,
        task=task,
        primary_worker_name=record.primary_worker_name,
        primary_worker_id=record.primary_worker_id,
        primary_hash=record.primary_hash,
        inject_tamper=False,
        is_reverification=True,
        existing_record=record,
        exclude_worker_names=[record.primary_worker_name, worker.name],
    )


def _count_verified_tasks(db: Session, job_id: str) -> int:
    db.flush()  # Sessions disable autoflush. Include the match just recorded.
    rows = db.scalars(
        select(VerificationRecord.task_id).where(
            VerificationRecord.job_id == job_id,
            VerificationRecord.status.in_(["matched", "reverified_match"]),
        )
    ).all()
    return len(set(rows))
