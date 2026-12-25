from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class QueueAdapter(ABC):
    name: str

    @abstractmethod
    def enqueue_task(self, envelope: dict[str, Any], delay_seconds: float = 0.0) -> str:
        """Enqueue a task envelope and return the broker message/job ID."""

    @abstractmethod
    def cancel_task(self, broker_job_id: str | None) -> None:
        """Best-effort cancellation/removal of a queued task."""

    @abstractmethod
    def get_stats(self) -> dict[str, Any]:
        """Return live queue depth and health metrics."""

    @abstractmethod
    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        """Send a control command (e.g., disconnect/reconnect simulation) to a worker."""
