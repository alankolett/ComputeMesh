from __future__ import annotations

import json
import logging
from datetime import timedelta
from typing import Any

from redis import Redis
from rq import Queue
from rq.job import Job as RQJob
from rq.registry import FailedJobRegistry, FinishedJobRegistry, ScheduledJobRegistry, StartedJobRegistry

from app.queue.base import QueueAdapter

logger = logging.getLogger(__name__)


class RedisRQAdapter(QueueAdapter):
    """Default local queue backed by Redis + RQ."""

    name = "redis"

    def __init__(self, redis_url: str, queue_name: str = "computemesh", default_timeout: int = 120) -> None:
        self.redis_url = redis_url
        self.queue_name = queue_name
        self.default_timeout = default_timeout
        self.redis = Redis.from_url(redis_url, decode_responses=False)
        self.queue = Queue(name=queue_name, connection=self.redis, default_timeout=default_timeout)

    def enqueue_task(self, envelope: dict[str, Any], delay_seconds: float = 0.0) -> str:
        # Use string function reference so backend does not import worker dependencies.
        if delay_seconds and delay_seconds > 0:
            job = self.queue.enqueue_in(
                timedelta(seconds=delay_seconds),
                "worker_tasks.execute_envelope",
                envelope,
                job_id=envelope.get("rq_job_id"),
                job_timeout=self.default_timeout,
                meta={"task_id": envelope.get("task_id"), "job_id": envelope.get("job_id")},
            )
        else:
            job = self.queue.enqueue(
                "worker_tasks.execute_envelope",
                envelope,
                job_id=envelope.get("rq_job_id"),
                job_timeout=self.default_timeout,
                meta={"task_id": envelope.get("task_id"), "job_id": envelope.get("job_id")},
            )
        return job.id

    def cancel_task(self, broker_job_id: str | None) -> None:
        if not broker_job_id:
            return
        try:
            rq_job = RQJob.fetch(broker_job_id, connection=self.redis)
            rq_job.cancel()
            rq_job.delete()
        except Exception as exc:  # pragma: no cover - best effort cleanup
            logger.debug("Could not cancel RQ job %s: %s", broker_job_id, exc)

    def get_stats(self) -> dict[str, Any]:
        try:
            self.redis.ping()
            started = StartedJobRegistry(queue=self.queue)
            failed = FailedJobRegistry(queue=self.queue)
            finished = FinishedJobRegistry(queue=self.queue)
            scheduled = ScheduledJobRegistry(queue=self.queue)
            return {
                "backend": "redis+rq",
                "connected": True,
                "queue_name": self.queue_name,
                "queued_count": self.queue.count,
                "started_count": len(started),
                "scheduled_count": len(scheduled),
                "failed_count": len(failed),
                "finished_count": len(finished),
            }
        except Exception as exc:
            return {
                "backend": "redis+rq",
                "connected": False,
                "queue_name": self.queue_name,
                "queued_count": 0,
                "error": str(exc),
            }

    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        channel = f"computemesh:control:{worker_name}"
        self.redis.publish(channel, json.dumps(payload))
