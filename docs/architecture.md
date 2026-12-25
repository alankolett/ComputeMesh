# ComputeMesh Architecture

ComputeMesh is a modular, fault-tolerant distributed computing prototype designed around strict separation of concerns across orchestration, queuing, execution, verification, and immutable audit logging.

## High-Level System Architecture

```mermaid
flowchart LR
    UI["React + TypeScript Console<br/>(Nginx :5173)"] <-->|REST + WebSocket| API["FastAPI Control Plane<br/>(:8000)"]
    API <--> DB[("PostgreSQL 16<br/>Off-Chain State & Audit")]
    API --> Q["Queue Adapter<br/>(Redis + RQ default / AWS SQS optional)"]
    Q --> W1["worker-1<br/>(Docker, non-root)"]
    Q --> W2["worker-2<br/>(Docker, non-root)"]
    Q --> W3["worker-3<br/>(Docker, non-root)"]
    Q --> W4["worker-4<br/>(Docker, non-root)"]
    Q --> W5["worker-5<br/>(Docker, non-root)"]
    W1 & W2 & W3 & W4 & W5 -->|Heartbeat + Results<br/>X-Worker-Secret| API
    API -->|Canonical Job Hash + Sim Credits| CHAIN["Hardhat Local Chain<br/>ComputeMeshRegistry.sol"]
```

## Component Responsibilities

### 1. Control Plane (`backend/`)
- **FastAPI** exposes REST endpoints for jobs, tasks, workers, failure events, dual-worker verification, blockchain inspection, benchmarks, and flagship demo orchestration.
- **Background Heartbeat Monitor** runs inside the backend lifespan loop (every `1.5s`), marking workers `degraded` when heartbeats lag and `offline` after `HEARTBEAT_TIMEOUT_SECONDS` (default `6.0s`).
- **Real-Time Telemetry** fans out structured events to both WebSocket (`/ws`) and Server-Sent Events (`/api/stream`) clients via an in-memory pub/sub broadcaster with a bounded history ring buffer.

### 2. Task Queue Abstraction (`backend/app/queue/`)
- `QueueAdapter` defines a clean interface: `enqueue_task`, `cancel_task`, `get_stats`, and `publish_control`.
- **Default**: `RedisRQAdapter` enqueues genuine `rq.job.Job` records into Redis and surfaces real `StartedJobRegistry`, `ScheduledJobRegistry`, `FailedJobRegistry`, and `FinishedJobRegistry` counts.
- **Optional Cloud Mode**: `AWSSQSAdapter` switches the broker to AWS SQS with IAM credentials via `boto3` when `QUEUE_BACKEND=sqs`.

### 3. Isolated Docker Workers (`worker/`)
- Five independent containers (`worker-1`..`worker-5`) run as non-root `workeruser` with explicit Docker limits (`cpus: 0.75`, `mem_limit: 512m`, `no-new-privileges:true`).
- Each worker spawns:
  - A configurable thread pool (`WORKER_CONCURRENCY=2`) consuming RQ jobs from Redis.
  - A dedicated heartbeat daemon reporting CPU, RSS memory, and active task slots.
  - A Redis pub/sub control listener allowing controlled disconnect/reconnect simulations **without** mounting `/var/run/docker.sock`.
- All image kernels (`grayscale`, `edge_detect`, `gaussian_blur`, `invert`, `sharpen`, `threshold`, `emboss`) operate on deterministically synthesized RGB frames and hash canonical raw pixel bytes:
  `SHA-256("CM1|{mode}|{width}x{height}|" + raw_pixel_bytes)`

### 4. Fault Tolerance & Idempotency State Machine

```mermaid
stateDiagram-v2
    [*] --> queued: Job decomposed into chunks
    queued --> running: Worker claims task + gets attempt_token
    running --> completed: Valid result matches active attempt_token
    running --> queued: Worker misses heartbeat (bounded retry + backoff)
    running --> failed: attempt_count >= max_retries
    queued --> cancelled: Job cancelled
    completed --> completed: Duplicate/stale submission REJECTED (no double credits)
```

### 5. Dual-Worker Result Verification
- Selected tasks (default 10% deterministic sample, or manual trigger) are re-enqueued with `exclude_worker_names: [primary_worker]`.
- Canonical SHA-256 digests are compared:
  - **Match** → `VerificationRecord.status = matched`.
  - **Mismatch** → Logs a `verification_mismatch` `FailureEvent`, flags the record, and automatically dispatches a **third** independent worker (`re_verification`) to break the tie and isolate the faulty node.

### 6. Blockchain Ledger (`contracts/contracts/ComputeMeshRegistry.sol`)
- Only compact audit proof is written on-chain: `jobId`, `outputHash` (`bytes32`), `taskCount`, `verifiedCount`, `simulatedCredits`, `completedAt`, and `recordedBy`.
- Enforces `DuplicateJobRecord` revert protection on-chain in addition to unique `job_id` constraints off-chain.
- Credits are strictly **simulated integer units** for prototype accounting.
