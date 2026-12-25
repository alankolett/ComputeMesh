from __future__ import annotations


def test_create_inspect_and_cancel_job(client, fake_queue):
    resp = client.post(
        "/api/jobs",
        json={
            "title": "Test Edge Job",
            "task_type": "edge_detect",
            "total_tasks": 12,
            "chunk_size": 4,
            "verification_sample_rate": 0.25,
        },
    )
    assert resp.status_code == 201
    job = resp.json()
    assert job["total_tasks"] == 12
    assert job["status"] == "queued"
    assert job["queued_tasks"] == 12
    assert len(fake_queue.enqueued) == 12

    detail = client.get(f"/api/jobs/{job['id']}")
    assert detail.status_code == 200
    assert len(detail.json()["tasks"]) == 12

    cancel = client.post(f"/api/jobs/{job['id']}/cancel")
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"
    assert len(fake_queue.cancelled) == 12


def test_reject_arbitrary_task_type(client):
    resp = client.post(
        "/api/jobs",
        json={"title": "Evil Job", "task_type": "run_shell_script", "total_tasks": 2},
    )
    assert resp.status_code == 400
    assert "Unsupported task_type" in resp.json()["detail"]


def test_report_export(client, worker_headers):
    w = client.post("/api/workers/register", json={"name": "worker-1"}, headers=worker_headers).json()
    job = client.post(
        "/api/jobs",
        json={"title": "Report Test", "task_type": "invert", "total_tasks": 1, "verification_sample_rate": 0.0},
    ).json()
    task = client.get(f"/api/jobs/{job['id']}").json()["tasks"][0]
    claim = client.post(
        f"/api/tasks/{task['id']}/claim",
        json={"worker_id": w["id"], "worker_name": "worker-1", "task_id": task["id"]},
        headers=worker_headers,
    ).json()
    assert claim["accepted"] is True
    res = client.post(
        f"/api/tasks/{task['id']}/result",
        json={
            "worker_id": w["id"],
            "worker_name": "worker-1",
            "attempt_token": claim["attempt_token"],
            "output_hash": "a" * 64,
            "execution_duration_ms": 18.4,
            "output_size_bytes": 196608,
        },
        headers=worker_headers,
    )
    assert res.status_code == 200
    assert res.json()["accepted"] is True

    report = client.get(f"/api/jobs/{job['id']}/report")
    assert report.status_code == 200
    body = report.json()
    assert body["job"]["status"] == "completed"
    assert body["job"]["final_output_hash"] is not None
    assert body["job"]["simulated_credits"] > 0
