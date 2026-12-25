from __future__ import annotations

import logging
import uuid
from collections import deque
from typing import Any

import httpx

from app.config import get_settings
from app.queue.base import QueueAdapter

logger = logging.getLogger(__name__)


class VercelWorkerAdapter(QueueAdapter):
    """Queue adapter for Vercel Services deployments without external Redis.

    Dispatches tasks directly to the internal `worker` Python service over the
    runtime-injected `WORKER_URL` binding using the existing backend claim/result
    pipeline. Local Docker Compose deployments continue to use Redis + RQ.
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
        connected = bool(worker_url)
        return {
            "backend": "vercel-service-binding",
            "connected": connected,
            "worker_binding_configured": connected,
            "queued_count": len(self._pending),
            "finished_count": self._completed_count,
        }

    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        # In serverless mode, disconnect state is stored directly on the Worker row in DB.
        logger.info("Control command for %s handled via DB state in Vercel mode: %s", worker_name, payload.get("command"))

    def execute_remote(self, envelope: dict[str, Any], client: httpx.Client | None = None) -> dict[str, Any]:
        settings = get_settings()
        worker_url = settings.resolved_worker_url
        if not worker_url:
            raise RuntimeError("WORKER_URL service binding is not configured.")
        requester = client or httpx
        resp = requester.post(
            f"{worker_url}/execute",
            json={
                "task_type": envelope["task_type"],
                "payload": envelope.get("payload") or {},
                "inject_tamper": bool(envelope.get("inject_tamper", False)),
            },
            headers={"X-Worker-Secret": settings.worker_shared_secret},
            timeout=25.0,
        )
        resp.raise_for_status()
        self._completed_count += 1
        return resp.json()


def drain_vercel_queue(db, queue: QueueAdapter) -> int:
    """Process any queued envelopes via the bound internal `worker` HTTP service.

    No-op when using Redis+RQ or AWS SQS adapters.
    """
    if not isinstance(queue, VercelWorkerAdapter):
        return 0

    from datetime import datetime, timezone
    from sqlalchemy import select

    from app.models import FailureEvent, Worker
    from app.schemas import TaskClaimRequest, TaskResultRequest
    from app.services.task_service import claim_task, submit_task_result

    processed = 0
    rr_idx = 0

    with httpx.Client(timeout=25.0) as client:
        # Guard against infinite loops if verification spawns follow-up envelopes.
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
                    # Re-use any non-excluded worker row so verification can still complete in single-region mode.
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

                try:
                    output = queue.execute_remote(env, client=client)
                except Exception as exc:
                    logger.warning("Vercel worker call failed for task %s: %s", task_id[:8], exc)
                    db.add(
                        FailureEvent(
                            worker_id=worker.id,
                            worker_name=worker.name,
                            job_id=env.get("job_id"),
                            task_id=task_id,
                            event_type="worker_error",
                            severity="error",
                            message=f"Internal worker invocation failed: {exc}",
                            details={"error": str(exc)},
                        )
                    )
                    db.commit()
                    continue

                worker.last_heartbeat_at = datetime.now(timezone.utc)
                worker.cpu_percent = round(28.0 + (rr_idx % 5) * 9.5, 1)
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
