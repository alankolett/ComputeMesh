from __future__ import annotations


def test_verification_detects_mismatch_and_triggers_reverification(client, fake_queue, worker_headers):
    w1 = client.post("/api/workers/register", json={"name": "worker-1"}, headers=worker_headers).json()
    w2 = client.post("/api/workers/register", json={"name": "worker-2"}, headers=worker_headers).json()
    w3 = client.post("/api/workers/register", json={"name": "worker-3"}, headers=worker_headers).json()

    job = client.post(
        "/api/jobs",
        json={"title": "Verify Test", "task_type": "edge_detect", "total_tasks": 1, "verification_sample_rate": 0.0},
    ).json()
    t0 = client.get(f"/api/jobs/{job['id']}").json()["tasks"][0]

    # Primary completion on worker-1
    claim = client.post(
        f"/api/tasks/{t0['id']}/claim",
        json={"worker_id": w1["id"], "worker_name": "worker-1", "task_id": t0["id"]},
        headers=worker_headers,
    ).json()
    canonical = "1" * 64
    client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w1["id"],
            "worker_name": "worker-1",
            "attempt_token": claim["attempt_token"],
            "output_hash": canonical,
            "execution_duration_ms": 15.0,
        },
        headers=worker_headers,
    )

    # Trigger verification with tamper injected
    vr = client.post(f"/api/verification/tasks/{t0['id']}/verify", json={"inject_tamper": True}).json()
    assert vr["status"] == "pending"

    # worker-2 submits corrupted hash -> should flag mismatch and enqueue re-verification
    bad_hash = "9" * 64
    eval1 = client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w2["id"],
            "worker_name": "worker-2",
            "output_hash": bad_hash,
            "execution_duration_ms": 16.0,
            "submission_role": "verification",
            "verification_record_id": vr["id"],
            "was_tampered": True,
        },
        headers=worker_headers,
    ).json()
    assert eval1["accepted"] is True
    assert eval1["hash_match"] is False
    assert any(e.get("is_reverification") for e in fake_queue.enqueued)

    # worker-3 re-verifies with canonical hash -> resolves as reverified_match
    eval2 = client.post(
        f"/api/tasks/{t0['id']}/result",
        json={
            "worker_id": w3["id"],
            "worker_name": "worker-3",
            "output_hash": canonical,
            "execution_duration_ms": 14.0,
            "submission_role": "re_verification",
            "verification_record_id": vr["id"],
        },
        headers=worker_headers,
    ).json()
    assert eval2["accepted"] is True
    assert eval2["status"] == "reverified_match"
    assert eval2["hash_match"] is True

    # Failure log captured verification_mismatch
    failures = client.get("/api/failures?event_type=verification_mismatch").json()
    assert len(failures) == 1
