# Flagship 100-Task Failure Recovery Demo

ComputeMesh includes a repeatable, one-click demonstration that exercises the entire distributed stack with zero mock data.

## What Happens During the Demo

1. **Enqueue 100 deterministic tasks**: The backend creates a 100-task `edge_detect` job split into 10 chunks and pushes 100 real RQ jobs into Redis.
2. **Parallel execution across 5 workers**: `worker-1` through `worker-5` concurrently claim tasks (2 slots each = 10 concurrent executions) and stream live events over WebSocket.
3. **Mid-flight worker disconnect**: Once ~28 tasks complete, the demo orchestrator sends a controlled `disconnect` command over Redis pub/sub to `worker-3`. The container genuinely halts heartbeats and withholds any in-flight result.
4. **Automatic missed-heartbeat detection**: After `HEARTBEAT_TIMEOUT_SECONDS` (default 6s), the backend monitor marks `worker-3` `degraded` → `offline` and logs `heartbeat_missed` and `worker_offline` events.
5. **Unfinished task recovery**: Any unfinished `running` tasks owned by `worker-3` are cancelled in RQ, incremented with bounded exponential backoff, logged as `task_requeued`, and reassigned to the four healthy workers.
6. **Independent verification**: 10% of completed tasks are independently recomputed by a *different* worker and compared via canonical SHA-256.
7. **On-chain commit**: Once all 100 tasks finish and verifications pass, the canonical Merkle-like job output hash and simulated credit total are recorded on `ComputeMeshRegistry.sol` running in the local Hardhat node.
8. **Report export**: Download the complete JSON audit report directly from the Overview banner or Job Explorer.

## Running the Demo

### Via UI
1. Open `http://localhost:5173`.
2. Click **Launch Flagship Demo** (or **Run 100-Task Demo** in the header).
3. Watch the live progress stepper, topology packet routing, and real-time WebSocket event feed.
4. Switch to **Failure Lab**, **Verification**, and **Blockchain Ledger** to inspect every logged recovery event, hash comparison, and on-chain transaction.

### Via CLI
```bash
curl -s -X POST http://localhost:8000/api/demo/run | jq .
```

### Real Container Kill Test (Optional)
You can also verify real container failure without simulation controls:
```bash
docker stop computemesh-worker-4
# Observe automatic offline detection & task reassignment in Failure Lab
docker start computemesh-worker-4
# Observe worker_recovered event once heartbeats resume
```

### Tamper Detection Walkthrough
1. Navigate to **Verification** in the sidebar.
2. Select any completed task.
3. Click **Inject Tamper** — the verifier flips 1 pixel channel bit before hashing.
4. Observe the flagged `mismatch` record, `verification_mismatch` audit log entry, and automatic third-worker `reverified_match` resolution.
