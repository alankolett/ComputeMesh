from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import FailureEvent, Job, Task, Worker
from app.queue.base import QueueAdapter
from app.schemas import WorkerHeartbeatRequest, WorkerRegisterRequest
from app.security import APPROVED_TASK_TYPES, compute_attempt_token
from app.services.events import broadcaster

logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def register_worker(db: Session, payload: WorkerRegisterRequest) -> Worker:
    now = utcnow()
    worker = db.scalar(select(Worker).where(Worker.name == payload.name))
    supported = payload.supported_tasks or sorted(APPROVED_TASK_TYPES.keys())
    if worker:
        worker.hostname = payload.hostname
        worker.concurrency = payload.concurrency
        worker.supported_tasks = supported
        worker.capabilities = payload.capabilities
        worker.control_url = payload.control_url
        worker.last_heartbeat_at = now
        if not worker.simulated_disconnect:
            worker.status = "online"
            worker.disconnected_at = None
    else:
        worker = Worker(
            name=payload.name,
            hostname=payload.hostname,
            status="online",
            concurrency=payload.concurrency,
            supported_tasks=supported,
            capabilities=payload.capabilities,
            control_url=payload.control_url,
            last_heartbeat_at=now,
            registered_at=now,
        )
        db.add(worker)

    db.commit()
    db.refresh(worker)
    broadcaster.publish(
        "worker_updated",
        {
            "worker_id": worker.id,
            "name": worker.name,
            "status": worker.status,
            "active_tasks": worker.active_tasks,
            "completed_tasks": worker.completed_tasks,
            "cpu_percent": worker.cpu_percent,
            "memory_mb": worker.memory_mb,
        },
    )
    return worker


def record_heartbeat(db: Session, worker_id: str, payload: WorkerHeartbeatRequest) -> Worker | None:
    worker = db.get(Worker, worker_id)
    if not worker:
        return None
    was_offline = worker.status == "offline"
    worker.last_heartbeat_at = utcnow()
    worker.active_tasks = payload.active_tasks
    worker.cpu_percent = round(payload.cpu_percent, 1)
    worker.memory_mb = round(payload.memory_mb, 1)
    worker.simulated_disconnect = False
    if worker.status in ("offline", "degraded", "recovering"):
        worker.status = "online"
        worker.disconnected_at = None
        if was_offline:
            db.add(
                FailureEvent(
                    worker_id=worker.id,
                    worker_name=worker.name,
                    event_type="worker_recovered",
                    severity="info",
                    message=f"Worker {worker.name} resumed heartbeats and returned ONLINE.",
                    details={"hostname": worker.hostname},
                )
            )
    else:
        worker.status = payload.status if payload.status in ("online", "degraded", "draining") else "online"

    db.commit()
    db.refresh(worker)
    broadcaster.publish(
        "worker_heartbeat",
        {
            "worker_id": worker.id,
            "name": worker.name,
            "status": worker.status,
            "active_tasks": worker.active_tasks,
            "completed_tasks": worker.completed_tasks,
            "cpu_percent": worker.cpu_percent,
            "memory_mb": worker.memory_mb,
            "last_heartbeat_at": worker.last_heartbeat_at.isoformat(),
        },
    )
    return worker


def detect_and_recover_stale_workers(db: Session, queue: QueueAdapter) -> dict[str, int]:
    """Check all workers for missed heartbeats, mark offline, and requeue unfinished tasks."""
    settings = get_settings()
    now = utcnow()
    degraded_after = timedelta(seconds=max(2.5, settings.heartbeat_timeout_seconds * 0.55))
    offline_after = timedelta(seconds=settings.heartbeat_timeout_seconds)

    workers = db.scalars(select(Worker)).all()
    marked_offline = 0
    requeued_tasks = 0
    failed_tasks = 0

    for worker in workers:
        age = now - _as_aware(worker.last_heartbeat_at)
        if worker.status == "online" and age >= degraded_after and age < offline_after:
            worker.status = "degraded"
            db.add(
                FailureEvent(
                    worker_id=worker.id,
                    worker_name=worker.name,
                    event_type="heartbeat_missed",
                    severity="warning",
                    message=f"Worker {worker.name} missed heartbeat ({age.total_seconds():.1f}s elapsed).",
                    details={"elapsed_seconds": round(age.total_seconds(), 2)},
                )
            )
            broadcaster.publish(
                "worker_updated",
                {"worker_id": worker.id, "name": worker.name, "status": "degraded"},
            )
            continue

        if worker.status in ("online", "degraded", "recovering") and age >= offline_after:
            worker.status = "offline"
            worker.disconnected_at = now
            worker.active_tasks = 0
            worker.cpu_percent = 0.0
            marked_offline += 1

            db.add(
                FailureEvent(
                    worker_id=worker.id,
                    worker_name=worker.name,
                    event_type="worker_offline",
                    severity="critical",
                    message=(
                        f"Worker {worker.name} declared OFFLINE after {age.total_seconds():.1f}s without heartbeat."
                    ),
                    details={
                        "elapsed_seconds": round(age.total_seconds(), 2),
                        "simulated": worker.simulated_disconnect,
                    },
                )
            )
            broadcaster.publish(
                "worker_offline",
                {
                    "worker_id": worker.id,
                    "name": worker.name,
                    "status": "offline",
                    "elapsed_seconds": round(age.total_seconds(), 2),
                    "simulated": worker.simulated_disconnect,
                },
            )

            # Requeue every unfinished RUNNING task assigned to this dead worker.
            orphaned = db.scalars(
                select(Task).where(
                    Task.assigned_worker_id == worker.id,
                    Task.status == "running",
                )
            ).all()
            for task in orphaned:
                r, f = _requeue_or_fail_task(db, queue, task, worker, settings.retry_backoff_base_seconds)
                requeued_tasks += r
                failed_tasks += f
            db.flush()

    # Also catch any orphaned running tasks whose worker was already offline from a prior pass.
    offline_worker_ids = [w.id for w in workers if w.status == "offline"]
    if offline_worker_ids:
        stragglers = db.scalars(
            select(Task).where(
                Task.assigned_worker_id.in_(offline_worker_ids),
                Task.status == "running",
            )
        ).all()
        for task in stragglers:
            w = db.get(Worker, task.assigned_worker_id) if task.assigned_worker_id else None
            r, f = _requeue_or_fail_task(db, queue, task, w, settings.retry_backoff_base_seconds)
            requeued_tasks += r
            failed_tasks += f

    db.commit()

    return {
        "marked_offline": marked_offline,
        "requeued_tasks": requeued_tasks,
        "failed_tasks": failed_tasks,
    }


def _requeue_or_fail_task(
    db: Session,
    queue: QueueAdapter,
    task: Task,
    dead_worker: Worker | None,
    backoff_base: float,
) -> tuple[int, int]:
    job = db.get(Job, task.job_id, with_for_update=True)
    if not job or job.status == "cancelled":
        task.status = "cancelled"
        return 0, 0

    worker_name = dead_worker.name if dead_worker else "unknown"
    old_rq_id = task.rq_job_id
    queue.cancel_task(old_rq_id)

    if task.attempt_count >= task.max_retries:
        task.status = "failed"
        task.error_message = f"Exceeded max retries ({task.max_retries}) after worker {worker_name} failure."
        task.current_attempt_token = None
        job.failed_tasks += 1
        job.running_tasks = max(0, job.running_tasks - 1)
        db.add(
            FailureEvent(
                worker_id=dead_worker.id if dead_worker else None,
                worker_name=worker_name,
                job_id=job.id,
                task_id=task.id,
                event_type="task_failed_max_retries",
                severity="error",
                message=f"Task #{task.task_index} failed permanently after {task.max_retries} retries.",
                details={"attempt_count": task.attempt_count},
            )
        )
        return 0, 1

    backoff = round(min(backoff_base * (1.5 ** max(0, task.attempt_count - 1)), 10.0), 2)
    # Keep demo recovery snappy while still using real bounded exponential backoff.
    if job.is_demo:
        backoff = min(backoff, 1.5)

    task.status = "queued"
    task.assigned_worker_id = None
    task.current_attempt_token = compute_attempt_token(task.id, task.attempt_count + 1)
    task.next_retry_at = utcnow() + timedelta(seconds=backoff)
    task.error_message = f"Requeued after worker {worker_name} missed heartbeat (backoff {backoff}s)."
    job.retried_tasks += 1

    envelope = {
        "task_id": task.id,
        "job_id": job.id,
        "task_index": task.task_index,
        "task_type": task.task_type,
        "payload": task.payload,
        "attempt_number": task.attempt_count + 1,
        "is_verification": False,
        "is_reverification": False,
        "exclude_worker_names": [worker_name],
        "requeued_from": worker_name,
    }
    task.rq_job_id = queue.enqueue_task(envelope, delay_seconds=0.0)

    db.add(
        FailureEvent(
            worker_id=dead_worker.id if dead_worker else None,
            worker_name=worker_name,
            job_id=job.id,
            task_id=task.id,
            event_type="task_requeued",
            severity="warning",
            message=(
                f"Task #{task.task_index} recovered from offline worker {worker_name} and re-queued "
                f"(attempt {task.attempt_count + 1}/{task.max_retries}, backoff={backoff}s)."
            ),
            details={"backoff_seconds": backoff, "requeued_from": worker_name},
        )
    )
    broadcaster.publish(
        "task_requeued",
        {
            "job_id": job.id,
            "task_id": task.id,
            "task_index": task.task_index,
            "from_worker": worker_name,
            "attempt_next": task.attempt_count + 1,
            "backoff_seconds": backoff,
        },
    )
    # Sync job counters accurately
    from app.services.task_service import sync_job_counters

    sync_job_counters(db, job)
    return 1, 0


def simulate_worker_disconnect(
    db: Session,
    queue: QueueAdapter,
    worker_id: str,
    duration_seconds: float | None = 15.0,
    reason: str = "Manual disconnect simulation",
) -> Worker | None:
    worker = db.get(Worker, worker_id)
    if not worker:
        return None
    worker.simulated_disconnect = True
    worker.fault_injection_mode = "disconnect"
    db.add(
        FailureEvent(
            worker_id=worker.id,
            worker_name=worker.name,
            event_type="disconnect_simulated",
            severity="warning",
            message=(
                f"Disconnect simulation triggered on {worker.name} "
                f"({duration_seconds:.0f}s): {reason}. Waiting for heartbeat monitor to detect."
                if duration_seconds
                else f"Indefinite disconnect simulation triggered on {worker.name}: {reason}."
            ),
            details={"duration_seconds": duration_seconds, "reason": reason},
        )
    )
    if queue.name == "vercel-worker":
        worker.status = "offline"
        worker.disconnected_at = utcnow()
        worker.active_tasks = 0
        worker.cpu_percent = 0.0
        db.add(
            FailureEvent(
                worker_id=worker.id,
                worker_name=worker.name,
                event_type="worker_offline",
                severity="critical",
                message=f"Worker {worker.name} marked OFFLINE (simulated disconnect).",
                details={"duration_seconds": duration_seconds, "mode": "vercel"},
            )
        )
    db.commit()

    # Notify the actual worker container via Redis pub/sub so it halts heartbeats & task claims.
    queue.publish_control(
        worker.name,
        {
            "command": "disconnect",
            "duration_seconds": duration_seconds,
            "reason": reason,
        },
    )
    broadcaster.publish(
        "disconnect_simulated",
        {
            "worker_id": worker.id,
            "name": worker.name,
            "duration_seconds": duration_seconds,
            "reason": reason,
        },
    )
    db.refresh(worker)
    return worker


def restore_timed_workers(db: Session, queue: QueueAdapter) -> None:
    """Virtual workers have no heartbeat process. Apply elapsed timers on access."""
    if queue.name != "vercel-worker":
        return
    for worker in db.scalars(select(Worker).where(Worker.simulated_disconnect.is_(True))).all():
        if not worker.disconnected_at:
            continue
        event = db.scalar(select(FailureEvent).where(
            FailureEvent.worker_id == worker.id,
            FailureEvent.event_type == "disconnect_simulated",
        ).order_by(FailureEvent.created_at.desc()).limit(1))
        duration = event.details.get("duration_seconds") if event else None
        if duration is not None and utcnow() >= _as_aware(worker.disconnected_at) + timedelta(seconds=duration):
            reconnect_worker(db, queue, worker.id)


def reconnect_worker(db: Session, queue: QueueAdapter, worker_id: str) -> Worker | None:
    worker = db.get(Worker, worker_id)
    if not worker:
        return None
    worker.simulated_disconnect = False
    worker.fault_injection_mode = None
    if queue.name == "vercel-worker":
        worker.status = "online"
        worker.disconnected_at = None
        worker.last_heartbeat_at = utcnow()
        db.add(
            FailureEvent(
                worker_id=worker.id,
                worker_name=worker.name,
                event_type="worker_recovered",
                severity="info",
                message=f"Worker {worker.name} reconnected and returned ONLINE.",
                details={"mode": "vercel"},
            )
        )
    db.commit()
    queue.publish_control(worker.name, {"command": "reconnect"})
    broadcaster.publish(
        "worker_reconnecting",
        {"worker_id": worker.id, "name": worker.name},
    )
    db.refresh(worker)
    return worker
