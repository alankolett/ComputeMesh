from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

# Force isolated SQLite test database & test environment before importing app
os.environ["APP_ENV"] = "test"
_test_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + (Path(_test_dir.name) / "test.db").as_posix()
os.environ["QUEUE_BACKEND"] = "redis"
os.environ.pop("VERCEL", None)
os.environ["BLOCKCHAIN_ENABLED"] = "false"
os.environ["WORKER_SHARED_SECRET"] = "test-worker-secret"

from app.database import Base, SessionLocal, engine
from app.main import app
from app.queue.base import QueueAdapter
from app.queue import factory as queue_factory


@pytest.fixture(scope="session", autouse=True)
def close_database():
    yield
    engine.dispose()
    _test_dir.cleanup()


class FakeQueueAdapter(QueueAdapter):
    name = "fake-redis"

    def __init__(self) -> None:
        self.enqueued: list[dict[str, Any]] = []
        self.cancelled: list[str] = []
        self.controls: list[tuple[str, dict[str, Any]]] = []

    def enqueue_task(self, envelope: dict[str, Any], delay_seconds: float = 0.0) -> str:
        job_id = f"fake-rq-{len(self.enqueued) + 1}"
        self.enqueued.append({**envelope, "_delay": delay_seconds, "_rq_id": job_id})
        return job_id

    def cancel_task(self, broker_job_id: str | None) -> None:
        if broker_job_id:
            self.cancelled.append(broker_job_id)

    def get_stats(self) -> dict[str, Any]:
        return {"backend": "fake-redis", "connected": True, "queued_count": len(self.enqueued)}

    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        self.controls.append((worker_name, payload))


@pytest.fixture()
def fake_queue(monkeypatch):
    fq = FakeQueueAdapter()
    if hasattr(queue_factory.get_queue_adapter, "cache_clear"):
        queue_factory.get_queue_adapter.cache_clear()
    monkeypatch.setattr("app.queue.factory.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.jobs.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.tasks.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.workers.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.verification.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.demo.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.dashboard.get_queue_adapter", lambda: fq)
    monkeypatch.setattr("app.routers.health.get_queue_adapter", lambda: fq)
    return fq


@pytest.fixture()
def db_session():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        yield session


@pytest.fixture()
def client(db_session, fake_queue):
    with TestClient(app) as tc:
        yield tc


@pytest.fixture()
def worker_headers() -> dict[str, str]:
    return {"X-Worker-Secret": "test-worker-secret"}
