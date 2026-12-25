from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Job, Worker
from app.queue.base import QueueAdapter
from app.schemas import DemoRunRequest, JobCreateRequest
from app.services.events import broadcaster
from app.services.job_service import create_job
from app.services.worker_service import simulate_worker_disconnect

logger = logging.getLogger(__name__)


def start_flagship_demo(db: Session, queue: QueueAdapter, req: DemoRunRequest) -> Job:
    """Launch the repeatable 100-task, 5-worker flagship failure-recovery demonstration."""
    online_workers = db.scalars(
        select(Worker).where(Worker.status == "online").order_by(Worker.name)
    ).all()

    # Pick worker-3 if available, otherwise middle healthy worker
    target_worker = next(
        (w for w in online_workers if w.name == "worker-3"),
        online_workers[len(online_workers) // 2] if online_workers else None,
    )

    demo_state = {
        "phase": "distributing",
        "target_worker_id": target_worker.id if target_worker else None,
        "target_worker_name": target_worker.name if target_worker else None,
        "disconnect_after_tasks": req.disconnect_after_tasks,
        "disconnect_duration_seconds": req.disconnect_duration_seconds,
        "disconnect_triggered": False,
        "active_workers_at_start": len(online_workers),
        "started_at": datetime.now(timezone.utc).isoformat(),
    }

    job_req = JobCreateRequest(
        title=f"Flagship Demo — {req.total_tasks} {req.task_type.replace('_', ' ').title()} Tasks",
        description=(
            "Repeatable end-to-end ComputeMesh demonstration: distributes 100 deterministic "
            "image-processing tasks across Docker workers, disconnects one worker mid-execution, "
            "detects missed heartbeats, reassigns unfinished tasks, independently verifies outputs, "
            "and commits the final canonical hash on-chain."
        ),
        task_type=req.task_type,
        total_tasks=req.total_tasks,
        chunk_size=10,
        image_width=256,
        image_height=256,
        verification_sample_rate=req.verification_sample_rate,
        parameters={"is_demo": True},
    )
    job = create_job(db=db, queue=queue, req=job_req, is_demo=True, demo_state=demo_state)

    broadcaster.publish(
        "demo_started",
        {
            "job_id": job.id,
            "total_tasks": req.total_tasks,
            "target_worker_name": demo_state["target_worker_name"],
            "disconnect_after_tasks": req.disconnect_after_tasks,
            "active_workers": len(online_workers),
        },
    )
    return job


_demo_lock = threading.Lock()


def on_demo_progress(db: Session, queue: QueueAdapter, job: Job) -> None:
    """Trigger controlled mid-flight disconnect once enough tasks have started executing."""
    with _demo_lock:
        db.refresh(job)
        state = dict(job.demo_state or {})
        if state.get("disconnect_triggered"):
            return
        trigger_at = int(state.get("disconnect_after_tasks", 28))
        if job.completed_tasks < trigger_at:
            return

        target_id = state.get("target_worker_id")
        if not target_id:
            return

        state["disconnect_triggered"] = True
        state["phase"] = "disconnecting_worker"
        state["disconnect_triggered_at_task"] = job.completed_tasks
        state["disconnect_triggered_at"] = datetime.now(timezone.utc).isoformat()
        job.demo_state = state
        db.commit()

    simulate_worker_disconnect(
        db=db,
        queue=queue,
        worker_id=target_id,
        duration_seconds=float(state.get("disconnect_duration_seconds", 22.0)),
        reason=f"Flagship demo mid-flight disconnect at task {job.completed_tasks}/{job.total_tasks}",
    )
