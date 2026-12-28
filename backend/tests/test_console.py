from datetime import timedelta

import pytest
from sqlalchemy import select

from app.models import Worker
from app.queue.http_worker_adapter import VercelWorkerAdapter


@pytest.fixture()
def console(client, db_session, monkeypatch):
    queue = VercelWorkerAdapter()
    monkeypatch.delenv("WORKER_URL", raising=False)
    for module in ("jobs", "demo", "workers", "dashboard", "benchmarks", "verification"):
        monkeypatch.setattr(f"app.routers.{module}.get_queue_adapter", lambda: queue)
    for n in range(1, 6):
        db_session.add(Worker(name=f"worker-{n}", status="online"))
    db_session.commit()
    return client


def test_demo_and_report(console):
    job = console.post("/api/demo/run", json={"total_tasks": 12, "disconnect_after_tasks": 5}).raise_for_status().json()
    assert job["status"] == "completed"
    assert job["completed_tasks"] == 12
    assert job["verified_tasks"] == 2
    assert job["retried_tasks"] > 0
    assert console.get("/api/demo/latest").json()["id"] == job["id"]
    report = console.get(f"/api/jobs/{job['id']}/report").raise_for_status()
    assert "attachment" in report.headers["content-disposition"]
    assert console.get("/api/failures").json()


def test_timers_and_offline_submission(console, db_session):
    workers = db_session.scalars(select(Worker)).all()
    for index, worker in enumerate(workers):
        console.post(f"/api/workers/{worker.id}/simulate-disconnect",
                     json={"duration_seconds": 5 if index == 0 else None}).raise_for_status()
    assert console.post("/api/jobs", json={"title": "No workers"}).status_code == 409
    assert not console.get("/api/jobs").json()
    db_session.refresh(workers[0])
    workers[0].disconnected_at -= timedelta(seconds=10)
    db_session.commit()
    assert console.get("/api/dashboard/overview").json()["metrics"]["online_workers"] == 1
    assert console.post("/api/demo/run", json={}).status_code == 409
    console.post(f"/api/workers/{workers[1].id}/reconnect").raise_for_status()
    assert len([w for w in console.get("/api/workers").json() if w["status"] == "online"]) == 2


def test_benchmark_and_verification(console):
    job = console.post("/api/benchmarks/run", json={"total_tasks": 10}).raise_for_status().json()
    assert job["status"] == "completed"
    assert console.get("/api/benchmarks").json()
    tasks = console.get(f"/api/jobs/{job['id']}").json()["tasks"]
    for task, tamper in zip([t for t in tasks if not t["requires_verification"]], [False, True]):
        url = f"/api/verification/tasks/{task['id']}/verify"
        result = console.post(url, json={"inject_tamper": tamper}).raise_for_status().json()
        assert result["status"] == ("reverified_match" if tamper else "matched")
        assert console.get(f"/api/tasks/{task['id']}").json()["results"]
    assert console.get("/api/verification").json()["summary"]["reverified_match"] >= 1
