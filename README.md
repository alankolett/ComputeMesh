<div align="center">

# ComputeMesh

**A fault-tolerant distributed computing network prototype with Dockerized worker nodes, deterministic SHA-256 verification, real-time telemetry, and an immutable Solidity completion ledger.**

![Tests](https://img.shields.io/badge/tests-37%20checks-10b981?style=flat-square&labelColor=09090b)
![Backend](https://img.shields.io/badge/backend-FastAPI%20%2B%20Python%203.12-fafafa?style=flat-square&labelColor=09090b)
![Frontend](https://img.shields.io/badge/frontend-React%2018%20%2B%20TS%20%2B%20Vite-fafafa?style=flat-square&labelColor=09090b)
![Queue](https://img.shields.io/badge/broker-Redis%20%2B%20RQ%20%7C%20SQS-fafafa?style=flat-square&labelColor=09090b)
![Contracts](https://img.shields.io/badge/contracts-Solidity%200.8.24%20%2B%20Hardhat-fafafa?style=flat-square&labelColor=09090b)
![Deploy](https://img.shields.io/badge/deploy-Docker%20Compose%20%7C%20Vercel%20Services-fafafa?style=flat-square&labelColor=09090b)

[Overview](#overview) · [Architecture](#architecture) · [Core Guarantees](#core-distributed-systems-guarantees) · [Local demo](#run-locally-without-docker) · [Docker](#quick-start-docker-compose) · [Vercel Services](#deploying-on-vercel-multi-service) · [API](#api-reference) · [Benchmarks](#benchmarks) · [Tests](#testing)

</div>

---

<p align="center">
  <img src="docs/screenshots/overview.png" alt="ComputeMesh Control Plane Overview" width="100%" />
</p>

## Overview

[Open the live console](https://computemesh-six.vercel.app/) · [Check API health](https://computemesh-six.vercel.app/api/health)

The public demo uses virtual workers and temporary storage. Reports and ledger entries can disappear on restart. Use generated test data only.

ComputeMesh models the full lifecycle of a verifiable distributed compute job—from decomposition and queuing to node failure recovery, adversarial output checking, and immutable proof settlement:

1. **Submit** an allowlisted computational job (no arbitrary code execution).
2. **Decompose** it into deterministic chunks and publish jobs to **Redis + RQ** (with drop-in **AWS SQS** and **Vercel Services HTTP** adapters).
3. **Execute** concurrently across **5 isolated non-root Docker worker containers** (`worker-1`–`worker-5`, 2 slots each = 10 executors).
4. **Detect & Recover** automatically when a worker stops sending heartbeats—via controlled simulation *or* `docker stop`—cancelling orphaned RQ jobs, backing off exponentially, and reassigning unfinished tasks without double-counting credits.
5. **Verify** sampled outputs by independently re-running them on a second worker and comparing canonical raw-pixel SHA-256 digests (`CM1` format). Mismatches trigger a third-worker tie-breaker.
6. **Commit Proof** by writing only the compact completion record (`jobId`, Merkle-like `outputHash`, counts, timestamp, simulated credits) to **`ComputeMeshRegistry.sol`** on Hardhat, leaving heavy execution metadata off-chain in **PostgreSQL**.

> **Disclaimer:** Credits tracked in PostgreSQL and `ComputeMeshRegistry.sol` are strictly **simulated integer accounting units** for prototype evaluation. ComputeMesh does not implement a real cryptocurrency, token sale, or payment system.

---

## Table of Contents

- [Architecture](#architecture)
  - [Local Docker Compose Topology](#local-docker-compose-topology-10-containers)
  - [Vercel Multi-Service Topology](#vercel-multi-service-topology)
- [Core Distributed Systems Guarantees](#core-distributed-systems-guarantees)
- [Smart Contract Interface](#smart-contract-interface-computemeshregistrysol)
- [Database Schema](#database-schema)
- [Engineering Post-Mortems (Bugs Caught & Fixed)](#engineering-post-mortems)
- [Control Plane Console (8 Views)](#control-plane-console)
- [Flagship 100-Task Demo](#flagship-100-task-failure-recovery-demo)
- [Benchmarks](#benchmarks)
- [API Reference](#api-reference)
- [Security Model](#security-model)
- [Quick Start (Docker Compose)](#quick-start-docker-compose)
- [Deploying on Vercel (Multi-Service)](#deploying-on-vercel-multi-service)
- [Optional AWS SQS + Lambda Adapter](#optional-aws-sqs--lambda-adapter)
- [Environment Variables](#environment-variables)
- [Testing](#testing)
- [Implemented vs Simulated vs Roadmap](#implemented-vs-simulated-vs-roadmap)
- [Troubleshooting](#troubleshooting)
- [Repository Layout](#repository-layout)

---

## Architecture

ComputeMesh runs in two deployment modes from the same monorepo without compromising local fidelity:

### Local Docker Compose Topology (10 Containers)

```mermaid
flowchart LR
    UI["React + TS Console<br/>Nginx :5173"] <-->|"REST + /ws"| API["FastAPI Control Plane<br/>:8000"]
    API <--> DB[("PostgreSQL 16<br/>Alembic Schema")]
    API --> Q["Redis 7 + RQ<br/>Queue + Control Pub/Sub"]
    Q --> W1["worker-1<br/>non-root · 2 slots"]
    Q --> W2["worker-2<br/>non-root · 2 slots"]
    Q --> W3["worker-3<br/>non-root · 2 slots"]
    Q --> W4["worker-4<br/>non-root · 2 slots"]
    Q --> W5["worker-5<br/>non-root · 2 slots"]
    W1 & W2 & W3 & W4 & W5 -->|"HMAC X-Worker-Secret<br/>Heartbeats + Results"| API
    API -->|"Web3.py HTTPProvider<br/>deployment.json volume"| CHAIN["Hardhat Node + Gateway<br/>:8545 -> 127.0.0.1:8546"]
```

### Vercel Multi-Service Topology

Configured in root [`vercel.json`](vercel.json) using Vercel Services with strictly acyclic internal bindings (zero shared Docker volumes required):

```mermaid
flowchart LR
    PUB(("Public<br/>HTTPS")) -->|"/api/(.*)"| BE["backend<br/>FastAPI (app.main:app)"]
    PUB -->|"/(.*)"| FE["frontend<br/>Vite static (dist/)"]
    BE -.->|"binding: WORKER_URL"| WK["worker (internal)<br/>FastAPI (app:app)"]
    BE -.->|"binding: CONTRACTS_URL"| CT["contracts (internal)<br/>Container (PORT=80)"]
```

| Service | Root | Runtime / Framework | Visibility | Bindings Declared |
| --- | --- | --- | --- | --- |
| `frontend` | `frontend/` | Vite (`dist/`) | Public (`/(.*)`) | — |
| `backend` | `backend/` | FastAPI (`app.main:app`) | Public (`/api/(.*)`) | `CONTRACTS_URL` → `contracts`, `WORKER_URL` → `worker` |
| `worker` | `worker/` | FastAPI (`app:app`) | Internal only | — |
| `contracts` | `contracts/` | Container (`Dockerfile`, `PORT=80`) | Internal only | — |

When `VERCEL` is set without an explicit `QUEUE_BACKEND`, `backend` automatically selects `VercelWorkerAdapter` ([`backend/app/queue/http_worker_adapter.py`](backend/app/queue/http_worker_adapter.py)) and invokes the private `worker` service over `WORKER_URL` with HTTP keep-alive. Without `DATABASE_URL`, it defaults to writable `sqlite:////tmp/computemesh.db`. When running Docker Compose, `PostgreSQL`, `Redis + RQ`, 5 persistent worker daemons, and `Hardhat` are always active.

---

## Core Distributed Systems Guarantees

### 1. Exact-Once Claiming & Attempt-Token Fencing

Every task claim issues a unique HMAC-derived `attempt_token` stored on `tasks.current_attempt_token`. Late results from a worker that stalled and was replaced are rejected as `stale_rejected`; duplicate submissions for already-completed tasks are rejected as `duplicate_rejected` with **zero duplicate credits**.

```mermaid
sequenceDiagram
    participant C as Control Plane
    participant Q as Redis + RQ
    participant W3 as worker-3
    participant W1 as worker-1

    C->>Q: Enqueue task #32 (after DB commit)
    W3->>Q: blpop task #32 (slot reserved)
    W3->>C: POST /api/tasks/32/claim
    C-->>W3: attempt_token = tok_1
    Note over W3: Disconnect triggered!<br/>Heartbeats halted.
    C->>C: Heartbeat timeout (>6s) -> worker-3 OFFLINE
    C->>Q: Cancel old RQ job & re-enqueue task #32 (backoff 1.5s)
    W1->>Q: blpop task #32
    W1->>C: POST /api/tasks/32/claim
    C-->>W1: attempt_token = tok_2 (invalidates tok_1)
    W3-->>C: Late result (tok_1) -> REJECTED (stale_rejected)
    W1->>C: Valid result (tok_2) -> ACCEPTED
```

### 2. Heartbeat-Driven Failure Detection

A background monitor in `backend/app/main.py` checks `workers.last_heartbeat_at` every `1.5s`:

| Condition | Transition | Action |
| --- | --- | --- |
| Heartbeat age `< 3.3s` | `online` | Normal scheduling |
| `3.3s <= age < 6.0s` | `degraded` | Logs `heartbeat_missed` warning event |
| `age >= 6.0s` | `offline` | Logs `worker_offline`, cancels orphaned RQ jobs, increments bounded exponential backoff, requeues `running` tasks (`max_retries = 3`) |
| Heartbeats resume | `online` | Logs `worker_recovered` info event |

### 3. Deterministic Execution & Dual-Worker Verification

Workers generate identical synthetic RGB frames strictly from `(seed, task_index)` using SHA-256-seeded PRNG (zero external downloads or filesystem state), run one of **7 allowlisted Pillow kernels**, and hash canonical raw pixel bytes rather than compressed PNGs to avoid zlib/metadata nondeterminism:

```text
CM1|{mode}|{width}x{height}|{raw_pixel_bytes}  -->  SHA-256 (64 hex chars)
```

Approved kernels: `grayscale`, `edge_detect`, `gaussian_blur`, `invert`, `sharpen`, `threshold`, `emboss`.

Sampled tasks (default `10%`) are re-enqueued with `exclude_worker_names: [primary_worker]`:
- **Match** → `verification_records.status = matched`
- **Mismatch** → logs `verification_mismatch` `FailureEvent` and automatically dispatches a **third distinct worker** (`re_verification`) to break the tie (`reverified_match` or `reverified_failed`).

### 4. Deterministic Job Output Proof

Once all tasks complete and no sampled verifications remain pending, the backend aggregates sorted `(task_index, sha256)` pairs into a single Merkle-like root hash:

```python
canonical = "\n".join(f"{idx}:{h}" for idx, h in sorted(task_hashes)).encode("utf-8")
final_output_hash = hashlib.sha256(canonical).hexdigest()
```

---

## Smart Contract Interface (`ComputeMeshRegistry.sol`)

Deployed automatically on startup to Hardhat (`chainId: 31337`), wrapped behind [`contracts/scripts/server.js`](contracts/scripts/server.js) which serves `/health`, `/deployment.json`, and proxies JSON-RPC calls.

| Member | Type | Purpose |
| --- | --- | --- |
| `recordJobCompletion(jobId, outputHash, taskCount, verifiedCount, simulatedCredits)` | `external onlyRecorder` | Writes immutable `JobRecord`, increments totals, emits `JobCompleted` |
| `isJobRecorded(jobId)` | `external view` | Duplicate pre-check used by backend |
| `getJobRecord(jobId)` | `external view` | Returns on-chain struct queried live in **Blockchain Ledger** |
| `setRecorder(recorder, authorized)` | `external onlyOwner` | Manages authorized backend recorder addresses |
| `DuplicateJobRecord(jobId)` | `error` | Reverts any attempt to double-record a job or double-mint credits |

**On-chain vs Off-chain separation:** Only `jobId`, `outputHash` (`bytes32`), `taskCount`, `verifiedCount`, `simulatedCredits`, `completedAt`, and `recordedBy` live on-chain. Task chunks, base64 PNG previews, retry histories, and failure logs remain strictly in PostgreSQL.

---

## Database Schema

Managed with SQLAlchemy 2.0 and Alembic ([`backend/alembic/versions/0001_initial_schema.py`](backend/alembic/versions/0001_initial_schema.py)). Every table uses UUID primary keys, timezone-aware timestamps, foreign-key constraints, and query indexes.

```mermaid
erDiagram
    users ||--o{ jobs : owns
    jobs ||--o{ tasks : decomposes_into
    jobs ||--o| blockchain_transactions : settles_to
    workers ||--o{ tasks : assigned_to
    workers ||--o{ failure_events : triggers
    tasks ||--o{ results : produces
    tasks ||--o{ verification_records : verified_by
    jobs ||--o{ benchmark_runs : measured_by
```

All 9 tables: `users`, `workers`, `jobs`, `tasks` (unique `(job_id, task_index)`), `results`, `failure_events`, `verification_records`, `blockchain_transactions` (unique `job_id`, unique `tx_hash`), `benchmark_runs`.

---

## Engineering Post-Mortems

Building and stress-testing the real 100-task pipeline uncovered three genuine distributed-systems bugs—all caught by automated tests or live execution and fixed cleanly:

| # | Bug Discovered | Root Cause | Fix |
| --- | --- | --- | --- |
| **1** | **Enqueue-before-commit race** (tasks silently skipped on `/claim`) | `job_service.create_job()` pushed task IDs to Redis *before* `db.commit()`, so fast workers popped jobs and received `task_not_found` | Commit PostgreSQL job & task rows **before** publishing to Redis/RQ, plus short retry on transient `task_not_found` |
| **2** | **Worker thread-pool hoarding & stale drop** | Concurrency slot was incremented inside the executor thread instead of before `blpop`, letting one worker buffer 36 un-claimed tasks in memory | Separated `_reserved_slots` (acquired atomically before `blpop`) from `_active_tasks`, and re-pushed pre-claim jobs to Redis if disconnected |
| **3** | **Double-requeue & stale counters** (`autoflush=False`) | `detect_and_recover_stale_workers()` queried stragglers and `sync_job_counters()` ran `GROUP BY status` before pending ORM mutations flushed | Added `db.flush()` before straggler scans and inside `sync_job_counters()`, plus a `threading.Lock` around `on_demo_progress()` |
| **4** | **Heartbeat ring-buffer starvation** | 5 workers emitting heartbeats every 2 s filled the 25-item `broadcaster` buffer in 10 s, hiding real `worker_offline` / `job_completed` events in Overview | Filtered `worker_heartbeat` before slicing recent events and hydrated directly from PostgreSQL (`FailureEvent`, `Job`, `BlockchainTransaction`) when empty |

---

## Design Trade-offs (Why Not X?)

| Decision | Chosen Approach | Why Not the Alternative |
| --- | --- | --- |
| **Task broker** | Redis + RQ | Lighter footprint and simpler failure semantics than Celery for a 10-container demo; queue interface (`QueueAdapter`) keeps AWS SQS and Vercel HTTP drop-in compatible |
| **Output hashing** | Canonical `CM1` raw pixels | Hashing PNG bytes breaks determinism across zlib/libpng versions and metadata timestamps; raw pixel framing guarantees exact cross-worker SHA-256 parity |
| **Worker disconnect** | Signed Redis pub/sub control channel | Mounting `/var/run/docker.sock` inside the backend grants root-equivalent host access; pub/sub exercises the exact same missed-heartbeat recovery path (and real `docker stop` also works) |
| **Duplicate protection** | DB `attempt_token` fencing + contract revert | Redis distributed locks expire mid-GC pause; fencing tokens checked inside the DB commit plus Solidity `DuplicateJobRecord` make double-rewards structurally impossible |
| **On-chain storage** | Proof hash + counts + simulated credits | Storing PNG outputs or retry logs on Ethereum is prohibitively expensive; separating off-chain execution data in PostgreSQL from the compact on-chain digest keeps gas flat (~310–362k) |

---

## Control Plane Console

The React console groups the eight views by monitoring, workloads and tools. Use **Ctrl+K** or **⌘K** for commands. On smaller screens, open the menu beside the page title.

| View | What you can do |
| --- | --- |
| **Overview** | Open a metric to inspect its details, see worker connections and busy slots, create jobs, follow progress and download the latest demo report. The compact diagram shows up to eight workers. |
| **Live Topology** | Interactive node map with live CPU/memory/heartbeat telemetry, slot utilization pips, Recharts completed-tasks chart, and slide-in node inspector drawer |
| **Job Explorer** | Submit allowlisted jobs (task type, count, chunk size, verification sample rate), status filter pills, interactive task chunk grid, cancel running jobs, export JSON report |
| **Task Details** | Canonical SHA-256 hash inspector, retained PNG preview thumbnail, submission/attempt audit table (showing `accepted`, `duplicate_rejected`, `stale_rejected`, `tampered`), manual verify / tamper triggers |
| **Failure Lab** | Per-worker timed or indefinite disconnect/reconnect controls (signed Redis pub/sub signal—no `docker.sock` mount!) + filterable recovery audit timeline |
| **Verification** | Summary metrics, character-level SHA-256 mismatch diff highlighting (`primary` vs `verifier` vs `re-verifier`), one-click **Clean Verify** and **Inject Tamper** controls |
| **Blockchain Ledger** | Visual Merkle proof bridge (`Off-Chain PostgreSQL → SHA-256 → On-Chain Registry`), live Hardhat block/contract status, copyable tx hashes, side-by-side on-chain vs off-chain JSON viewer |
| **Benchmarks** | Real measured throughput, avg vs p95 latency, and worker load-distribution charts auto-persisted from every completed job |

---

## Flagship 100-Task Failure-Recovery Demo

Launch from the top bar (**Run 100-task demo**) or via CLI:

```bash
make demo
# equivalent:
curl -s -X POST http://localhost:8000/api/demo/run | jq .
```

**Recorded end-to-end execution result** (job `88646b25-f729-4822-ac98-3c1cb6050250`):

- **100 / 100** `edge_detect` tasks completed in **7.48 s** (**13.37 tasks/s**, avg `335.04 ms` including 320 ms demo pacing)
- **Worker distribution**: `worker-5`: 26 · `worker-3`: 25 · `worker-1`: 24 · `worker-2`: 20 · `worker-4`: 5 *(disconnected mid-flight)*
- **Automatic recovery**: `worker-4` missed heartbeats → task `#32` recovered and re-queued (attempt `2/3`, backoff `1.5s`) and completed cleanly by a healthy node
- **Verification**: `8 / 8` sampled tasks matched canonical SHA-256 (`0` mismatches)
- **Tamper test**: Separate live 1-bit flip on a completed task → caught mismatch, logged `verification_mismatch`, auto-dispatched 3rd worker → resolved as `reverified_match`
- **Blockchain commit**: Confirmed on Hardhat block `#2` (`1200` simulated credits, gas `362,004`, tx `0x59049bf4…3d1a`); duplicate submission returned the existing tx without adding credits

<details>
<summary><b>Real execution report excerpt</b> (<code>GET /api/jobs/88646b25-f729-4822-ac98-3c1cb6050250/report</code>)</summary>

```json
{
  "job": {
    "id": "88646b25-f729-4822-ac98-3c1cb6050250",
    "status": "completed",
    "completed_tasks": 100,
    "retried_tasks": 1,
    "verified_tasks": 8,
    "final_output_hash": "59d0ee108f7d1cc8e08470665e84c3fee02a6d8b74259500228d8bf9bd2f3b1c"
  },
  "failure_and_recovery_events": [
    {
      "event_type": "task_requeued",
      "worker_name": "worker-4",
      "message": "Task #32 recovered from offline worker worker-4 and re-queued (attempt 2/3, backoff=1.5s)."
    },
    {
      "event_type": "duplicate_rejected",
      "message": "Duplicate blockchain completion rejected for job 88646b25 (already recorded)."
    }
  ],
  "sample_verification": {
    "primary_worker": "worker-5",
    "verifier_worker": "worker-3",
    "primary_hash": "1de53b0335d31cf43fb53c31fa3af4ad9c39dffb578eafab39fa60180a20024e",
    "status": "matched",
    "hash_match": true
  },
  "blockchain_record": {
    "network": "hardhat-local",
    "chain_id": 31337,
    "block_number": 2,
    "gas_used": 362004,
    "tx_hash": "0x59049bf46753cf592902675f49fb9ce1207ab4511247d9b4a01a29da9e863d1a",
    "simulated_credits": 1200,
    "status": "confirmed"
  }
}
```
</details>

Full walkthrough including real `docker stop` worker kills: [`docs/demo.md`](docs/demo.md).

---

## Benchmarks

Measured locally on Docker Compose (`5` workers × `2` concurrency = `10` slots, `cpus: 0.75`, `mem_limit: 512m`):

| Workload | Kernel | Tasks | Workers | Wall Clock | Throughput | Avg Task | p95 Task | Retries |
| --- | --- | ---: | :---: | ---: | ---: | ---: | ---: | ---: |
| Flagship Demo *(320 ms pacing)* | `edge_detect` | 100 | 5 → 4 | 7.48 s | **13.37 t/s** | 335.04 ms | 345.12 ms | 1 |
| Steady State | `grayscale` | 50 | 5 | 1.55 s | **32.16 t/s** | 12.44 ms | 17.33 ms | 0 |
| Batch Filter | `invert` | 20 | 5 | 0.69 s | **28.92 t/s** | 12.87 ms | 19.42 ms | 0 |

Details: [`docs/benchmarks.md`](docs/benchmarks.md).

---

## API Reference

Interactive Swagger docs are served at `http://localhost:8000/docs`.

| Domain | Method & Path | Auth | Description |
| --- | --- | --- | --- |
| **Health** | `GET /api/health` | Public | DB, queue, Hardhat chain, AWS Lambda adapter status |
| | `GET /api/task-types` | Public | Allowlisted deterministic task kernels & credit rates |
| **Auth** | `POST /api/auth/login` | Public | PBKDF2-SHA256 login returning HMAC session token |
| **Dashboard** | `GET /api/dashboard/overview` | Public | Aggregated live metrics, workers, recent jobs, failures, queue/chain status |
| **Jobs** | `GET /api/jobs` · `POST /api/jobs` | Public | List jobs (filter by `?status=`) or submit a chunked job |
| | `GET /api/jobs/{job_id}` | Public | Full job detail with tasks, failures, verifications, and tx |
| | `POST /api/jobs/{job_id}/cancel` | Public | Cancel queued/running tasks in DB and broker |
| | `GET /api/jobs/{job_id}/report` | Public | Downloadable JSON execution & audit report |
| **Tasks** | `GET /api/tasks` · `GET /api/tasks/{task_id}` | Public | List/inspect tasks, payload, PNG preview, and submission audit |
| | `POST /api/tasks/{task_id}/claim` | `X-Worker-Secret` | Atomic claim issuing `attempt_token` |
| | `POST /api/tasks/{task_id}/result` | `X-Worker-Secret` | Idempotent result ingestion (blocks stale/duplicate submissions) |
| | `POST /api/tasks/{task_id}/fail` | `X-Worker-Secret` | Report failure and trigger bounded retry/backoff |
| **Workers** | `GET /api/workers` | Public | List registered workers and live resource metrics |
| | `POST /api/workers/register` | `X-Worker-Secret` | Register or refresh a worker node |
| | `POST /api/workers/{id}/heartbeat` | `X-Worker-Secret` | Record heartbeat, CPU%, RSS MB, and active slots |
| | `POST /api/workers/{id}/simulate-disconnect` | Public | Send signed disconnect command over Redis pub/sub |
| | `POST /api/workers/{id}/reconnect` | Public | Send reconnect command to resume heartbeats |
| **Resilience** | `GET /api/failures` | Public | Filterable failure & recovery event audit log |
| **Verification** | `GET /api/verification` | Public | Summary counts and dual-worker comparison records |
| | `POST /api/verification/tasks/{id}/verify` | Public | Trigger independent verification (`inject_tamper: bool`) |
| **Blockchain** | `GET /api/blockchain/status` | Public | Live Hardhat connectivity, block height, contract address, totals |
| | `GET /api/blockchain/transactions` | Public | Confirmed on-chain transaction log |
| | `GET /api/blockchain/jobs/{job_id}` | Public | Side-by-side off-chain DB vs live on-chain contract record |
| | `POST /api/blockchain/jobs/{job_id}/record` | Public | Commit a completed job on-chain (idempotent) |
| **Demo & Perf** | `POST /api/demo/run` · `GET /api/demo/latest` | Public | Launch or inspect the 100-task flagship failure-recovery demo |
| | `GET /api/benchmarks` · `POST /api/benchmarks/run` | Public | List persisted benchmarks or trigger a benchmark job |
| **Streams** | `WS /ws` · `GET /api/stream` | Public | Real-time WebSocket and SSE event streams |

---

## Security Model

| Threat | Implemented Mitigation |
| --- | --- |
| Arbitrary code execution | Strict allowlist of 7 deterministic Pillow kernels; unknown `task_type` returns HTTP `400` and unknown parameter keys (`cmd`, `script`, etc.) are dropped |
| Container escape / host access | Non-root `workeruser`, `no-new-privileges:true`, `cpus: 0.75`, `mem_limit: 512m`; backend **never** mounts `/var/run/docker.sock` |
| Worker spoofing | Constant-time HMAC comparison of `X-Worker-Secret` on all worker registration, heartbeat, claim, result, and fail routes |
| Replay / duplicate rewards | Per-attempt `attempt_token` fencing, `stale_rejected` / `duplicate_rejected` audit records, unique `job_id` DB constraint, and on-chain `DuplicateJobRecord` revert |
| Corrupted worker outputs | Independent dual-worker SHA-256 comparison with automatic third-worker tie-breaker on mismatch |
| Secret exposure | `.env`, keys, and deployment artifacts excluded via [`.gitignore`](.gitignore); [`.env.example`](.env.example) contains placeholders only |
| Password storage | PBKDF2-HMAC-SHA256 (120,000 iterations) with per-user random salt |

Full threat model and production hardening checklist: [`docs/security.md`](docs/security.md).

---

## Run locally without Docker

Use Python 3.12 and Node.js 22 or 24. From the repository root in PowerShell, start the API in one terminal.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
Set-Location backend
$env:QUEUE_BACKEND = "vercel"
$env:DATABASE_URL = "sqlite:///./local-demo.db"
$env:BLOCKCHAIN_ENABLED = "false"
..\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

From the repository root in a second terminal, start the console.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

Open [the console](http://127.0.0.1:5173) and choose **New job**. The default job processes 25 images. Then choose **Run demo** and check the report for 100 completions, 10 verified tasks and a simulated recovery. Timed disconnections expire on the next dashboard or worker refresh. Use **Failure Lab** to reconnect a worker manually.

This setup runs the image kernels inside the API with five virtual workers. The simulation stores data in `backend/local-demo.db`. The ledger is disabled. Use Compose below to test independent worker processes, Redis delivery and the local chain.

## Quick Start (Docker Compose)

Docker publishes services on loopback. Override `UI_PORT`, `API_PORT` or `CHAIN_PORT` if the default host ports are occupied. For a health-checked startup run `docker compose up -d --build --wait`, then check that `/api/workers` lists five online workers. Stop the stack with `docker compose stop` to keep the volumes.

```bash
git clone https://github.com/alankolett/ComputeMesh.git
cd ComputeMesh
cp .env.example .env

# Build and start all 10 services
docker compose up -d --build

# Verify health and 5 online workers
docker compose ps
curl -s http://localhost:8000/api/health | jq .
curl -s http://localhost:8000/api/workers | jq '[.[] | {name, status}]'
```

- **Console**: http://localhost:5173
- **Swagger API Docs**: http://localhost:8000/docs
- **Hardhat RPC Gateway**: http://localhost:8545

---

## Deploying on Vercel (Multi-Service)

Import the repository root into [Vercel Services](https://vercel.com/docs/services). Keep the root at `./`. The [routing configuration](vercel.json) sends `/api/*` to FastAPI and other requests to Vite. The worker and contracts services stay private. Both Python services use Python 3.12 containers built from their respective `Dockerfile.vercel` files. Keep `contracts/scripts/start.sh` in LF format on Windows. The frontend build enables polling on both preview and custom domains.

1. Restrict access to the deployment. The prototype exposes job submission and worker controls without operator authentication. Replace development values for `WORKER_SHARED_SECRET`, `API_SECRET_KEY` and `SEED_ADMIN_PASSWORD`.
2. Set `QUEUE_BACKEND=vercel`. Service bindings supply `WORKER_URL` and `CONTRACTS_URL`. Only select `redis` if you also run persistent RQ consumers.
3. For shared state, set `DATABASE_URL` to a managed PostgreSQL URL using `postgresql+psycopg://`. With the same URL exported locally, run `python -m alembic upgrade head` from `backend/` before the first deployment. Without it, each instance uses its own temporary SQLite file and jobs may disappear between requests.
4. Deploy a preview. Check `/api/health`, `/api/dashboard/overview` and `/api/blockchain/status`. Submit a small job, inspect its tasks, and check the transaction before trying the longer demo.

The HTTP adapter runs tasks within the request and falls back to local computation if the worker is unreachable. Long jobs can exceed hosting time limits. Worker recovery and CPU readings are simulated in this mode. Hardhat state resets when the container restarts.

---

## Optional AWS SQS + Lambda Adapter

Local Redis + RQ is the default; **no AWS credentials are required**. To switch to AWS SQS + optional Lambda burst:

- Queue adapter: [`backend/app/queue/sqs_adapter.py`](backend/app/queue/sqs_adapter.py) (`QUEUE_BACKEND=sqs`)
- Lambda adapter & handler: [`backend/app/adapters/lambda_adapter.py`](backend/app/adapters/lambda_adapter.py) and [`infra/aws/lambda_handler.py`](infra/aws/lambda_handler.py)
- IaC template (SQS + 14-day DLQ + least-privilege IAM role + Lambda): [`infra/aws/cloudformation.yaml`](infra/aws/cloudformation.yaml)

Deployment instructions and estimated Free Tier monthly costs: [`docs/aws-deployment.md`](docs/aws-deployment.md).

---

## Environment Variables

See [`.env.example`](.env.example) for the complete template. Key settings:

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | Postgres in Compose / `/tmp` SQLite on Vercel | SQLAlchemy database connection URL |
| `QUEUE_BACKEND` | `redis` (`vercel` on Vercel unless explicitly overridden) | `redis`, `sqs`, or `vercel` |
| `REDIS_URL` | `redis://redis:6379/0` | Redis URL for RQ queue and worker control pub/sub |
| `WORKER_SHARED_SECRET` | *(change in prod)* | Shared secret validated via HMAC on internal worker routes |
| `HEARTBEAT_INTERVAL_SECONDS` | `2.0` | Worker heartbeat frequency |
| `HEARTBEAT_TIMEOUT_SECONDS` | `6.0` | Elapsed silence before marking worker `offline` and requeuing |
| `MAX_TASK_RETRIES` | `3` | Bounded retry limit per task |
| `VERIFICATION_SAMPLE_RATE` | `0.10` | Fraction of tasks scheduled for dual-worker verification |
| `CONTRACTS_URL` / `WORKER_URL` | *(injected by Vercel)* | Internal service bindings on Vercel Services |
| `HARDHAT_RPC_URL` | `http://hardhat:8545` | Hardhat RPC endpoint for Docker Compose / external RPC |

---

## Testing

Run each command in the indicated directory. Activate the Python environment first. The backend tests use a dedicated temporary SQLite database.

| Directory | Command | Tests | Coverage |
| --- | --- | ---: | --- |
| `backend` | `python -m pytest` | 19 | RQ publication ordering, jobs, reports, worker authentication, recovery timers, offline submissions, verification, benchmarks and serverless execution |
| `worker` | `python -m pytest` | 9 | Seven kernels, tamper detection and task validation |
| `frontend` | `npm ci && npm test && npm run build` | 5 | Navigation, components, default job validity, UTC dates and a separate production build |
| `contracts` | `npm ci && npm test` | 4 | Completion records, duplicates, permissions and validation |

The 37 tests exercise individual services and local integrations. Run a deployment smoke test separately to check network bindings, database migrations and persistence.

---

## Implemented vs Simulated vs Roadmap

Full transparency matrix: [`docs/feature-matrix.md`](docs/feature-matrix.md).

- **Implemented (Real Execution)**: PostgreSQL + Alembic schema, Redis + RQ broker, 5 isolated Docker workers, heartbeat recovery & exponential backoff, `attempt_token` fencing, deterministic Pillow kernels & `CM1` SHA-256 hashing, dual-worker verification + tamper re-verification, `ComputeMeshRegistry.sol` on Hardhat + Web3.py, responsive eight-view React console, Vercel Services multi-service config & internal bindings, 37 automated tests.
- **Simulated (Prototype Scope)**: Integer simulated credits (not cryptocurrency), Redis pub/sub disconnect simulation (real `docker stop` triggers the identical recovery path), procedural synthetic input frames, optional 1-bit tamper injection, ephemeral local Hardhat chain.
- **Optional / Future**: AWS SQS + Lambda production deployment, presigned S3/MinIO user image uploads, RBAC auth middleware on operator mutation routes, Kubernetes/KEDA autoscaling.

---

## Troubleshooting

- **Workers show `offline` after restarting `backend`**: Workers automatically re-register on `404` responses; allow 2–4 seconds for heartbeats to settle.
- **Port conflict on `5173`, `8000`, or `8545`**: Stop the conflicting process or update port mappings in `docker-compose.yml`.
- **Hardhat ledger shows `OFFLINE`**: Confirm `computemesh-hardhat` is healthy via `docker compose ps` and verify `http://localhost:8545/health` returns `{"deploymentReady": true}`.
- **Full clean reset**: `docker compose down -v && docker compose up -d --build`.

---

## Repository Layout

```text
ComputeMesh/
├── vercel.json                # Multi-service Vercel config with internal bindings
├── docker-compose.yml         # 10-container local cluster stack
├── .env.example               # Safe placeholder configuration (never commit .env)
├── Makefile                   # Shortcuts for up, down, test, demo
├── contracts/                 # Solidity 0.8.24 + Hardhat + HTTP gateway (server.js) + tests
├── backend/                   # FastAPI + SQLAlchemy 2.0 + Alembic + Redis/RQ + Vercel/SQS/Lambda adapters + tests
├── worker/                    # Docker daemon (worker_node.py) + Vercel HTTP entrypoint (app.py) + kernels + tests
├── frontend/                  # React 18 + TypeScript + Vite + Tailwind + Recharts + Nginx + Vitest
├── infra/aws/                 # Optional SQS + DLQ + Lambda CloudFormation stack & handler
└── docs/                      # Architecture, demo, benchmarks, security, AWS, feature matrix, screenshots
```

## License

MIT — built for engineering showcase, portfolio, and technical interview review.