from __future__ import annotations

from app.config import get_settings
from app.models import FailureEvent, Job, Worker
from app.queue.http_worker_adapter import VercelWorkerAdapter
from app.services.events import broadcaster
from app.services.local_compute import execute_deterministic_fallback


def test_vercel_empty_env_vars_default_safely(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("QUEUE_BACKEND", "")
    monkeypatch.setenv("REDIS_URL", "")
    get_settings.cache_clear()
    try:
        s = get_settings()
        assert s.resolved_database_url == "sqlite:////tmp/computemesh.db"
        assert s.resolved_queue_backend == "vercel"
        monkeypatch.setenv("REDIS_URL", "redis://example.invalid")
        assert s.resolved_queue_backend == "vercel"
        monkeypatch.setenv("QUEUE_BACKEND", "redis")
        assert s.resolved_queue_backend == "redis"
    finally:
        get_settings.cache_clear()


def test_local_compute_deterministic_and_tamper():
    payload = {"seed": "cm-test-seed", "task_index": 7, "width": 128, "height": 128}
    r1 = execute_deterministic_fallback("edge_detect", payload, inject_tamper=False)
    r2 = execute_deterministic_fallback("edge_detect", payload, inject_tamper=False)
    tampered = execute_deterministic_fallback("edge_detect", payload, inject_tamper=True)

    assert r1["output_hash"] == r2["output_hash"]
    assert r1["output_hash"] != tampered["output_hash"]
    assert tampered["was_tampered"] is True
    assert r1["preview_png_b64"]


def test_vercel_adapter_fallback_when_worker_unreachable(monkeypatch):
    monkeypatch.setenv("WORKER_URL", "http://127.0.0.1:1")
    get_settings.cache_clear()
    try:
        adapter = VercelWorkerAdapter()
        out = adapter.execute_remote(
            {
                "task_type": "grayscale",
                "payload": {"seed": "fallback-seed", "task_index": 1, "width": 64, "height": 64},
            }
        )
        assert len(out["output_hash"]) == 64
        assert out["output_metadata"]["execution_path"] == "in-process-fallback"
    finally:
        get_settings.cache_clear()


def test_dashboard_hydrates_recent_events_when_broadcaster_empty(db_session, client):
    worker = Worker(
        name="worker-hydr",
        hostname="hydr-host",
        status="offline",
        concurrency=2,
        completed_tasks=5,
        supported_tasks=["edge_detect"],
    )
    db_session.add(worker)
    db_session.flush()
    db_session.add(
        FailureEvent(
            worker_id=worker.id,
            worker_name=worker.name,
            event_type="worker_offline",
            severity="critical",
            message="Test worker offline event",
            details={"elapsed_seconds": 9.2},
        )
    )
    db_session.add(
        Job(
            title="Hydration Test Job",
            task_type="edge_detect",
            status="completed",
            total_tasks=5,
            completed_tasks=5,
            retried_tasks=1,
            simulated_credits=50,
            seed="hydr-job",
        )
    )
    db_session.commit()

    # Clear broadcaster in-memory ring buffer to simulate restart / serverless cold start
    broadcaster._history.clear()

    resp = client.get("/api/dashboard/overview")
    assert resp.status_code == 200
    events = resp.json()["recent_events"]
    assert len(events) >= 1
    assert any(e["type"] == "worker_offline" for e in events)
