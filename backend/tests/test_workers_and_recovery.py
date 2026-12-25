from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.models import Worker
from app.services.worker_service import detect_and_recover_stale_workers


def test_missed_heartbeat_requeues_unfinished_task(client, db_session, fake_queue, worker_headers):
    w1 = client.post("/api/workers/register", json={"name": "worker-1"}, headers=worker_headers).json()
    w2 = client.post("/api/workers/register", json={"name": "worker-2"}, headers=worker_headers).json()

    job = client.post(
        "/api/jobs",
        json={"title": "Recovery Test", "task_type": "grayscale", "total_tasks": 2, "verification_sample_rate": 0.0},
    ).json()
    tasks = client.get(f"/api/jobs/{job['id']}").json()["tasks"]
    t0 = tasks[0]

    # worker-1 claims t0
    claim = client.post(
        f"/api/tasks/{t0['id']}/claim",
        json={"worker_id": w1["id"], "worker_name": "worker-1", "task_id": t0["id"]},
        headers=worker_headers,
    ).json()
    assert claim["accepted"] is True

    # Simulate worker-1 missing heartbeats beyond timeout
    db_w1 = db_session.get(Worker, w1["id"])
    db_w1.last_heartbeat_at = datetime.now(timezone.utc) - timedelta(seconds=30)
    db_session.commit()

    stats = detect_and_recover_stale_workers(db_session, fake_queue)
    assert stats["marked_offline"] == 1
    assert stats["requeued_tasks"] == 1

    # worker-1 should now be offline and t0 requeued with incremented retry count
    workers = {w["name"]: w for w in client.get("/api/workers").json()}
    assert workers["worker-1"]["status"] == "offline"
    assert workers["worker-2"]["status"] == "online"

    updated_task = client.get(f"/api/tasks/{t0['id']}").json()["task"]
    assert updated_task["status"] == "queued"

    # Stale result from worker-1 must be rejected!
    stale = client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w1["id"],
            "worker_name": "worker-1",
            "attempt_token": claim["attempt_token"],
            "output_hash": "b" * 64,
            "execution_duration_ms": 12.0,
        },
        headers=worker_headers,
    ).json()
    assert stale["accepted"] is False
    assert stale["status"] == "stale_rejected"

    # worker-2 recovers and completes t0 cleanly
    claim2 = client.post(
        f"/api/tasks/{t0['id']}/claim",
        json={"worker_id": w2["id"], "worker_name": "worker-2", "task_id": t0["id"]},
        headers=worker_headers,
    ).json()
    ok = client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w2["id"],
            "worker_name": "worker-2",
            "attempt_token": claim2["attempt_token"],
            "output_hash": "c" * 64,
            "execution_duration_ms": 14.0,
        },
        headers=worker_headers,
    ).json()
    assert ok["accepted"] is True

    # Duplicate submission must be rejected with zero extra credits
    dup = client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w2["id"],
            "worker_name": "worker-2",
            "attempt_token": claim2["attempt_token"],
            "output_hash": "c" * 64,
            "execution_duration_ms": 14.0,
        },
        headers=worker_headers,
    ).json()
    assert dup["accepted"] is False
    assert dup["status"] == "duplicate_rejected"

    job_after = client.get(f"/api/jobs/{job['id']}").json()["job"]
    assert job_after["completed_tasks"] == 1
    assert job_after["retried_tasks"] == 1
    assert job_after["simulated_credits"] == 10
