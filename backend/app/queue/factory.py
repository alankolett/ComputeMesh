from __future__ import annotations

from functools import lru_cache

from app.config import get_settings
from app.queue.base import QueueAdapter
from app.queue.http_worker_adapter import VercelWorkerAdapter
from app.queue.redis_rq import RedisRQAdapter
from app.queue.sqs_adapter import AWSSQSAdapter


@lru_cache
def get_queue_adapter() -> QueueAdapter:
    settings = get_settings()
    backend = settings.resolved_queue_backend
    if backend == "sqs":
        return AWSSQSAdapter(
            queue_url=settings.aws_sqs_queue_url,
            region=settings.aws_region,
            dlq_url=settings.aws_sqs_dlq_url,
        )
    if backend == "vercel":
        return VercelWorkerAdapter()
    return RedisRQAdapter(
        redis_url=settings.redis_url,
        queue_name=settings.rq_queue_name,
        default_timeout=max(60, settings.task_timeout_seconds * 2),
    )
