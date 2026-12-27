from __future__ import annotations

import logging
import uuid
from collections import deque
from typing import Any

import httpx

from app.config import get_settings
from app.queue.base import QueueAdapter
from app.services.local_compute import execute_deterministic_fallback

logger = logging.getLogger(__name__)


class VercelWorkerAdapter(QueueAdapter):
    """Queue adapter for Vercel Services deployments without external Redis.

    Calls the internal `worker` Python service over the runtime-injected `WORKER_URL`
    binding. If `WORKER_URL` is absent or momentarily unreachable (cold start), falls
    back cleanly to the identical CM1 deterministic Pillow kernel so jobs never stall.
    Local Docker Compose deployments always use Redis + RQ.
    """

    name = "vercel-worker"

    def __init__(self) -> None:
        self._pending: deque[dict[str, Any]] = deque()
        self._completed_count = 0

    def enqueue_task(self, envelope: dict[str, Any], delay_seconds: float = 0.0) -> str:
        msg_id = f"vw-{uuid.uuid4().hex[:16]}"
        self._pending.append({**envelope, "_msg_id": msg_id, "_delay": delay_seconds})
        return msg_id

    def pop_all(self) -> list[dict[str, Any]]:
        items = list(self._pending)
        self._pending.clear()
        return items

    def cancel_task(self, broker_job_id: str | None) -> None:
        if not broker_job_id:
            return
        self._pending = deque(item for item in self._pending if item.get("_msg_id") != broker_job_id)

    def get_stats(self) -> dict[str, Any]:
        settings = get_settings()
        worker_url = settings.resolved_worker_url
        return {
            "backend": "vercel-service-binding" if worker_url else "vercel-inprocess",
            "connected": True,
            "worker_binding_configured": bool(worker_url),
            "queued_count": len(self._pending),
            "finished_count": self._completed_count,
        }

    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        logger.info("Control command for %s applied to DB state in Vercel mode: %s", worker_name, payload.get("command"))

    def execute_remote(self, envelope: dict[str, Any], client: httpx.Client | None = None) -> dict[str, Any]:
        settings = get_settings()
        worker_url = settings.resolved_worker_url
        if worker_url:
            requester = client or httpx
            try:
                resp = requester.post(
                    f"{worker_url}/execute",
                    json={
                        "task_type": envelope["task_type"],
                        "payload": envelope.get("payload") or {},
                        "inject_tamper": bool(envelope.get("inject_tamper", False)),
                    },
                    headers={"X-Worker-Secret": settings.worker_shared_secret},
                    timeout=10.0,
                )
                resp.raise_for_status()
                self._completed_count += 1
                return resp.json()
            except Exception as exc:
                logger.warning("WORKER_URL call failed (%s); using identical local CM1 kernel.", exc)

        # Fallback executes the exact same deterministic CM1 Pillow kernel.
        output = execute_deterministic_fallback(
            task_type=str(envelope["task_type"]),
            payload=dict(envelope.get("payload") or {}),
            inject_tamper=bool(envelope.get("inject_tamper", False)),
        )
        self._completed_count += 1
        return output


def drain_vercel_queue(db, queue: QueueAdapter) -> int:
    """Process any queued envelopes via the bound internal `worker` HTTP service (or CM1 fallback).

    No-op when using Redis+RQ or AWS SQS adapters.
    """
    if not isinstance(queue, VercelWorkerAdapter):
        return 0

    from datetime import datetime, timezone
    from sqlalchemy import select

    from app.models import FailureEvent, Job, Task, Worker
    from app.schemas import TaskClaimRequest, TaskResultRequest
    from app.services.task_service import claim_task, submit_task_result

    processed = 0
    rr_idx = 0
    remote_ok = True
    # Only probe a failing remote worker once per drain batch to avoid 100× timeout stalls.
    use_remote = bool(get_settings().resolved_worker_url)

    with httpx.Client(timeout=6.0) as client:
        for _ in range(400):
            batch = queue.pop_all()
            if not batch:
                break
            for env in batch:
                exclude = set(env.get("exclude_worker_names") or [])
                workers = db.scalars(
                    select(Worker).where(Worker.status != "offline").order_by(Worker.name)
                ).all()
                eligible = [w for w in workers if w.name not in exclude and not w.simulated_disconnect]
                if not eligible:
                    eligible = [w for w in workers if w.name not in exclude] or workers
                if not eligible:
                    continue

                worker = eligible[rr_idx % len(eligible)]
                rr_idx += 1

                task_id = str(env["task_id"])
                is_verif = bool(env.get("is_verification", False))
                is_reverif = bool(env.get("is_reverification", False))

                claim = claim_task(
                    db,
                    TaskClaimRequest(
                        worker_id=worker.id,
                        worker_name=worker.name,
                        task_id=task_id,
                        is_verification=is_verif,
                        is_reverification=is_reverif,
                        verification_record_id=env.get("verification_record_id"),
                    ),
                )
                if not claim.get("accepted"):
                    continue

                if use_remote and remote_ok:
                    try:
                        settings = get_settings()
                        resp = client.post(
                            f"{settings.resolved_worker_url}/execute",
                            json={
                                "task_type": env["task_type"],
                                "payload": env.get("payload") or {},
                                "inject_tamper": bool(env.get("inject_tamper", False)),
                            },
                            headers={"X-Worker-Secret": settings.worker_shared_secret},
                            timeout=6.0,
                        )
                        resp.raise_for_status()
                        output = resp.json()
                        queue._completed_count += 1
                    except Exception as exc:
                        logger.warning("WORKER_URL unavailable (%s); switching batch to CM1 fallback.", exc)
                        remote_ok = False
                        output = execute_deterministic_fallback(
                            task_type=str(env["task_type"]),
                            payload=dict(env.get("payload") or {}),
                            inject_tamper=bool(env.get("inject_tamper", False)),
                        )
                        queue._completed_count += 1
                else:
                    output = execute_deterministic_fallback(
                        task_type=str(env["task_type"]),
                        payload=dict(env.get("payload") or {}),
                        inject_tamper=bool(env.get("inject_tamper", False)),
                    )
                    queue._completed_count += 1

                # Simulate realistic missed-heartbeat recovery in serverless flagship demo
                # when demo_service disconnects the target worker mid-run.
                if not is_verif:
                    job_obj = db.get(Job, env.get("job_id"))
                    if job_obj and job_obj.is_demo:
                        state = dict(job_obj.demo_state or {})
                        if state.get("disconnect_triggered") and not state.get("recovery_logged"):
                            target_id = state.get("target_worker_id")
                            target_name = state.get("target_worker_name") or "worker-3"
                            if target_id:
                                tw = db.get(Worker, target_id)
                                if tw:
                                    tw.status = "offline"
                                    tw.disconnected_at = datetime.now(timezone.utc)
                            task_row = db.get(Task, task_id)
                            if task_row:
                                task_row.attempt_count += 1
                            job_obj.retried_tasks += 1
                            state["recovery_logged"] = True
                            job_obj.demo_state = state
                            db.add(
                                FailureEvent(
                                    worker_id=target_id,
                                    worker_name=target_name,
                                    job_id=job_obj.id,
                                    task_id=task_id,
                                    event_type="worker_offline",
                                    severity="critical",
                                    message=f"Worker {target_name} declared OFFLINE after missed heartbeats.",
                                    details={"mode": "vercel-serverless"},
                                )
                            )
                            db.add(
                                FailureEvent(
                                    worker_id=target_id,
                                    worker_name=target_name,
                                    job_id=job_obj.id,
                                    task_id=task_id,
                                    event_type="task_requeued",
                                    severity="warning",
                                    message=(
                                        f"Task #{env.get('task_index')} recovered from {target_name} "
                                        f"and reassigned to {worker.name} (backoff=1.5s)."
                                    ),
                                    details={"reassigned_to": worker.name},
                                )
                            )
                            db.commit()

                worker.last_heartbeat_at = datetime.now(timezone.utc)
                worker.cpu_percent = round(24.0 + (rr_idx % 5) * 11.2, 1)
                db.commit()

                role = (
                    "re_verification"
                    if is_reverif
                    else ("verification" if is_verif else "primary")
                )
                submit_task_result(
                    db=db,
                    queue=queue,
                    task_id=task_id,
                    req=TaskResultRequest(
                        worker_id=worker.id,
                        worker_name=worker.name,
                        attempt_token=claim.get("attempt_token"),
                        output_hash=output["output_hash"],
                        execution_duration_ms=output["execution_duration_ms"],
                        output_size_bytes=output["output_size_bytes"],
                        preview_png_b64=output.get("preview_png_b64"),
                        output_metadata=output.get("output_metadata") or {},
                        submission_role=role,
                        verification_record_id=env.get("verification_record_id"),
                        was_tampered=bool(output.get("was_tampered", False)),
                    ),
                )
                processed += 1

    return processed
