from __future__ import annotations

import json
import logging
import os
import random
import signal
import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
from redis import Redis
from rq import Queue
from rq.job import Job as RQJob

from tasks import APPROVED_TASKS, execute_image_task

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("computemesh.worker")

WORKER_NAME = os.getenv("WORKER_NAME", f"worker-{socket.gethostname()[:8]}")
BACKEND_URL = os.getenv("BACKEND_URL", "http://backend:8000").rstrip("/")
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")
RQ_QUEUE_NAME = os.getenv("RQ_QUEUE_NAME", "computemesh")
WORKER_SHARED_SECRET = os.getenv("WORKER_SHARED_SECRET", "dev-local-worker-secret-change-in-prod")
WORKER_CONCURRENCY = max(1, int(os.getenv("WORKER_CONCURRENCY", "2")))
HEARTBEAT_INTERVAL = max(0.5, float(os.getenv("HEARTBEAT_INTERVAL_SECONDS", "2.0")))
TASK_TIMEOUT_SECONDS = max(5, int(os.getenv("TASK_TIMEOUT_SECONDS", "30")))


def _read_rss_mb() -> float:
    try:
        with open("/proc/self/status", "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("VmRSS:"):
                    kb = float(line.split()[1])
                    return round(kb / 1024.0, 1)
    except OSError:
        pass
    return 42.0


class ComputeMeshWorker:
    def __init__(self) -> None:
        self.worker_id: str | None = None
        self.stop_event = threading.Event()
        self.disconnected = threading.Event()
        self.disconnect_until: float | None = None
        self._state_lock = threading.Lock()
        self._active_tasks = 0
        self._reserved_slots = 0
        self.redis = Redis.from_url(REDIS_URL, decode_responses=False)
        self.queue = Queue(name=RQ_QUEUE_NAME, connection=self.redis)
        self.headers = {"X-Worker-Secret": WORKER_SHARED_SECRET}
        self.client = httpx.Client(base_url=BACKEND_URL, headers=self.headers, timeout=10.0)

    def _inc_active(self, delta: int) -> None:
        with self._state_lock:
            self._active_tasks = max(0, self._active_tasks + delta)

    def _release_slot(self) -> None:
        with self._state_lock:
            self._reserved_slots = max(0, self._reserved_slots - 1)

    def _get_active(self) -> int:
        with self._state_lock:
            return self._active_tasks

    def _estimate_cpu(self) -> float:
        active = self._get_active()
        base = 4.0 + (active / WORKER_CONCURRENCY) * 72.0
        return round(min(98.0, base + random.uniform(-2.0, 4.0)), 1)

    def register(self) -> None:
        payload = {
            "name": WORKER_NAME,
            "hostname": socket.gethostname(),
            "concurrency": WORKER_CONCURRENCY,
            "supported_tasks": sorted(APPROVED_TASKS),
            "capabilities": {
                "python_version": "3.12",
                "pillow": True,
                "canonical_hash": "CM1-sha256",
                "isolation": "docker-nonroot",
            },
        }
        while not self.stop_event.is_set():
            try:
                resp = self.client.post("/api/workers/register", json=payload)
                resp.raise_for_status()
                data = resp.json()
                self.worker_id = data["id"]
                logger.info("Registered %s as id=%s (concurrency=%d)", WORKER_NAME, self.worker_id, WORKER_CONCURRENCY)
                return
            except Exception as exc:
                logger.warning("Waiting for backend registration (%s): %s", BACKEND_URL, exc)
                time.sleep(2.0)

    def _heartbeat_loop(self) -> None:
        while not self.stop_event.is_set():
            # Check timed simulated disconnect expiration
            if self.disconnected.is_set():
                if self.disconnect_until is not None and time.monotonic() >= self.disconnect_until:
                    logger.info("Simulated disconnect expired on %s; reconnecting.", WORKER_NAME)
                    self.disconnected.clear()
                    self.disconnect_until = None
                else:
                    time.sleep(0.4)
                    continue

            if self.worker_id:
                try:
                    resp = self.client.post(
                        f"/api/workers/{self.worker_id}/heartbeat",
                        json={
                            "active_tasks": self._get_active(),
                            "cpu_percent": self._estimate_cpu(),
                            "memory_mb": _read_rss_mb(),
                            "status": "online",
                        },
                    )
                    if resp.status_code == 404:
                        logger.warning("Worker record missing on backend; re-registering.")
                        self.register()
                except Exception as exc:
                    logger.debug("Heartbeat failed for %s: %s", WORKER_NAME, exc)

            self.stop_event.wait(HEARTBEAT_INTERVAL)

    def _control_loop(self) -> None:
        """Listen on Redis pub/sub for controlled failure simulation commands."""
        channel = f"computemesh:control:{WORKER_NAME}"
        while not self.stop_event.is_set():
            try:
                pubsub = self.redis.pubsub(ignore_subscribe_messages=True)
                pubsub.subscribe(channel)
                logger.info("Subscribed to control channel %s", channel)
                for msg in pubsub.listen():
                    if self.stop_event.is_set():
                        break
                    if msg.get("type") != "message":
                        continue
                    data = json.loads(msg["data"].decode("utf-8"))
                    cmd = data.get("command")
                    if cmd == "disconnect":
                        duration = data.get("duration_seconds")
                        self.disconnected.set()
                        self.disconnect_until = (
                            time.monotonic() + float(duration) if duration is not None else None
                        )
                        logger.warning(
                            "SIMULATED DISCONNECT active on %s (duration=%s). Heartbeats paused.",
                            WORKER_NAME,
                            duration,
                        )
                    elif cmd == "reconnect":
                        self.disconnected.clear()
                        self.disconnect_until = None
                        logger.info("RECONNECT command received on %s. Resuming heartbeats.", WORKER_NAME)
            except Exception as exc:
                logger.warning("Control channel reconnecting on %s: %s", WORKER_NAME, exc)
                time.sleep(2.0)

    def _process_rq_job(self, rq_job: RQJob) -> None:
        envelope: dict[str, Any] = {}
        try:
            args = rq_job.args
            if args and isinstance(args[0], dict):
                envelope = args[0]
        except Exception as exc:
            logger.error("Failed to decode RQ job %s args: %s", rq_job.id, exc)
            self._release_slot()
            return

        if not envelope:
            self._release_slot()
            return

        exclude = set(envelope.get("exclude_worker_names") or [])
        if WORKER_NAME in exclude and not self.stop_event.is_set():
            # Allow a different healthy worker to execute independent verification or retry
            requeue_count = int(envelope.get("_bounce_count", 0))
            if requeue_count < 8:
                envelope["_bounce_count"] = requeue_count + 1
                time.sleep(0.15)
                self.queue.enqueue(
                    "worker_tasks.execute_envelope",
                    envelope,
                    job_timeout=max(60, TASK_TIMEOUT_SECONDS * 2),
                )
                self._release_slot()
                return

        if self.disconnected.is_set():
            # Re-push back to queue if disconnected before claiming so healthy workers execute it immediately.
            try:
                self.redis.rpush(self.queue.key, rq_job.id)
            except Exception:
                pass
            self._release_slot()
            return

        task_id = str(envelope.get("task_id", ""))
        task_type = str(envelope.get("task_type", ""))
        is_verification = bool(envelope.get("is_verification", False))
        is_reverification = bool(envelope.get("is_reverification", False))
        verification_record_id = envelope.get("verification_record_id")
        inject_tamper = bool(envelope.get("inject_tamper", False))

        if not self.worker_id:
            try:
                self.redis.rpush(self.queue.key, rq_job.id)
            except Exception:
                pass
            self._release_slot()
            return

        self._inc_active(1)
        attempt_token = None
        try:
            claim_data = None
            for _ in range(3):
                claim_resp = self.client.post(
                    f"/api/tasks/{task_id}/claim",
                    json={
                        "worker_id": self.worker_id,
                        "worker_name": WORKER_NAME,
                        "task_id": task_id,
                        "is_verification": is_verification,
                        "verification_record_id": verification_record_id,
                        "is_reverification": is_reverification,
                    },
                )
                if claim_resp.status_code != 200:
                    return
                claim_data = claim_resp.json()
                if claim_data.get("accepted"):
                    break
                if claim_data.get("reason") == "task_not_found":
                    time.sleep(0.15)
                    continue
                return
            if not claim_data or not claim_data.get("accepted"):
                return
            attempt_token = claim_data.get("attempt_token")

            # Execute approved deterministic workload
            result = execute_image_task(
                task_type=task_type,
                payload=dict(envelope.get("payload") or {}),
                inject_tamper=inject_tamper,
            )

            # If worker was disconnected mid-execution, drop result so heartbeat recovery takes over!
            if self.disconnected.is_set():
                logger.warning(
                    "Worker %s disconnected mid-task %s; withholding result for recovery.",
                    WORKER_NAME,
                    task_id[:8],
                )
                return

            role = (
                "re_verification"
                if is_reverification
                else ("verification" if is_verification else "primary")
            )
            submit_resp = self.client.post(
                f"/api/tasks/{task_id}/result",
                json={
                    "worker_id": self.worker_id,
                    "worker_name": WORKER_NAME,
                    "attempt_token": attempt_token,
                    "output_hash": result["output_hash"],
                    "execution_duration_ms": result["execution_duration_ms"],
                    "output_size_bytes": result["output_size_bytes"],
                    "preview_png_b64": result["preview_png_b64"],
                    "output_metadata": result["output_metadata"],
                    "submission_role": role,
                    "verification_record_id": verification_record_id,
                    "was_tampered": result["was_tampered"],
                },
            )
            if submit_resp.status_code == 200:
                res_status = submit_resp.json().get("status")
                logger.info(
                    "%s completed %s task %s (hash=%s, %.1fms, status=%s)",
                    WORKER_NAME,
                    role,
                    task_id[:8],
                    result["output_hash"][:10],
                    result["execution_duration_ms"],
                    res_status,
                )
        except Exception as exc:
            logger.error("Worker %s error on task %s: %s", WORKER_NAME, task_id[:8], exc)
            if not self.disconnected.is_set() and not is_verification and self.worker_id:
                try:
                    self.client.post(
                        f"/api/tasks/{task_id}/fail",
                        json={
                            "worker_id": self.worker_id,
                            "worker_name": WORKER_NAME,
                            "attempt_token": attempt_token,
                            "error_message": str(exc),
                        },
                    )
                except Exception:
                    pass
        finally:
            self._inc_active(-1)
            with self._state_lock:
                self._reserved_slots = max(0, self._reserved_slots - 1)

    def _dequeue_loop(self) -> None:
        with ThreadPoolExecutor(max_workers=WORKER_CONCURRENCY, thread_name_prefix=f"{WORKER_NAME}-exec") as pool:
            while not self.stop_event.is_set():
                if self.disconnected.is_set():
                    time.sleep(0.35)
                    continue
                with self._state_lock:
                    if self._reserved_slots >= WORKER_CONCURRENCY:
                        need_wait = True
                    else:
                        self._reserved_slots += 1
                        need_wait = False
                if need_wait:
                    time.sleep(0.05)
                    continue
                submitted = False
                try:
                    # Pop genuine RQ job ID from Redis queue list
                    item = self.redis.blpop([self.queue.key], timeout=1)
                    if not item:
                        continue
                    _, raw_job_id = item
                    job_id = raw_job_id.decode("utf-8") if isinstance(raw_job_id, bytes) else str(raw_job_id)
                    rq_job = RQJob.fetch(job_id, connection=self.redis)
                    pool.submit(self._process_rq_job, rq_job)
                    submitted = True
                except Exception as exc:
                    logger.debug("Dequeue cycle warning on %s: %s", WORKER_NAME, exc)
                    time.sleep(0.3)
                finally:
                    if not submitted:
                        with self._state_lock:
                            self._reserved_slots = max(0, self._reserved_slots - 1)

    def run(self) -> None:
        self.register()
        hb_thread = threading.Thread(target=self._heartbeat_loop, daemon=True, name="heartbeat")
        ctrl_thread = threading.Thread(target=self._control_loop, daemon=True, name="control")
        hb_thread.start()
        ctrl_thread.start()
        logger.info("Worker %s ready and listening on RQ queue '%s'", WORKER_NAME, RQ_QUEUE_NAME)
        self._dequeue_loop()

    def shutdown(self, *_args: Any) -> None:
        logger.info("Shutting down worker %s...", WORKER_NAME)
        self.stop_event.set()


def main() -> None:
    worker = ComputeMeshWorker()
    signal.signal(signal.SIGTERM, worker.shutdown)
    signal.signal(signal.SIGINT, worker.shutdown)
    worker.run()


if __name__ == "__main__":
    main()
