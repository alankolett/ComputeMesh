# ComputeMesh

**A fault-tolerant distributed computing network prototype with Dockerized workers, deterministic SHA-256 result verification, real-time telemetry, and an immutable Solidity audit ledger.**

Built with **React + TypeScript + Vite + Tailwind CSS**, **FastAPI**, **PostgreSQL + Alembic**, **Redis + RQ**, **Docker**, **Solidity + Hardhat**, and optional **AWS SQS + Lambda** adapters.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TS Console<br/>(Nginx :5173)"] <-->|REST + WebSocket| API["FastAPI Control Plane<br/>(:8000)"]
    API <--> DB[("PostgreSQL 16<br/>Off-Chain State")]
    API --> Q["Queue Adapter<br/>(Redis + RQ / AWS SQS)"]
    Q --> W1["worker-1 (Docker)"]
    Q --> W2["worker-2 (Docker)"]
    Q --> W3["worker-3 (Docker)"]
    Q --> W4["worker-4 (Docker)"]
    Q --> W5["worker-5 (Docker)"]
    W1 & W2 & W3 & W4 & W5 -->|Heartbeats + SHA-256 Results| API
    API -->|Canonical Job Hash + Sim Credits| CHAIN["Hardhat Local Chain<br/>ComputeMeshRegistry.sol"]
```

For full design details, state machines, and trade-offs, see [`docs/architecture.md`](docs/architecture.md).

---

## Key Features

- **Job Management**: Submit allowlisted deterministic image-processing jobs, decompose into chunks, track status (`queued`, `running`, `verifying`, `completed`, `failed`, `cancelled`), cancel runs, and download JSON execution reports.
- **5 Isolated Docker Workers**: Independent non-root containers (`cpus: 0.75`, `mem_limit: 512m`) with configurable concurrency (`WORKER_CONCURRENCY=2`), worker registration, periodic heartbeats, CPU/memory metrics, and HMAC-authenticated callbacks.
- **Automatic Fault Tolerance**: Heartbeat monitor detects missed heartbeats (`HEARTBEAT_TIMEOUT_SECONDS=6.0`), marks workers offline, cancels orphaned RQ jobs, applies bounded exponential backoff, and reassigns unfinished tasks without duplicate credit awards.
- **Deterministic Result Verification**: Canonical raw-pixel SHA-256 hashing across dual independent worker runs. Includes a **tamper-injection** mode that flips 1 pixel bit to prove mismatch detection and automatic third-worker re-verification.
- **Solidity Smart Contract Ledger**: `ComputeMeshRegistry.sol` deployed automatically to a local Hardhat node on startup. Records only compact proof (`jobId`, `outputHash`, `taskCount`, `verifiedCount`, `simulatedCredits`, `completedAt`) and reverts duplicate job records on-chain.
  > **Disclaimer:** Credits tracked in ComputeMesh are strictly **simulated integer units** for prototype accounting — not a cryptocurrency or payment system.
- **Optional AWS Adapters**: Drop-in `AWSSQSAdapter` (`QUEUE_BACKEND=sqs`), `AWSLambdaAdapter`, Lambda handler (`infra/aws/lambda_handler.py`), and CloudFormation IaC (`infra/aws/cloudformation.yaml`). **Local Redis is the default; no AWS credentials are required.**
- **8-Page Real-Time Dashboard**:
  1. Overview (KPIs, 1-click 100-task demo stepper, live topology, WebSocket event feed)
  2. Live Worker Topology (interactive SVG mesh + animated packet routing + utilization chart)
  3. Job Explorer (submission modal, chunk grid, cancel, JSON report export)
  4. Task Execution Details (SHA-256 inspector, PNG preview thumbnail, attempt/duplicate audit)
  5. Failure Simulation Laboratory (controlled disconnect/reconnect + filterable recovery log)
  6. Result Verification Centre (dual-worker comparison + tamper injection controls)
  7. Blockchain Audit Ledger (on-chain vs off-chain JSON separation viewer)
  8. Performance Benchmarks (live measured throughput, p50/p95 latency, worker distribution)

---

## Quick Start (Docker Compose)

```bash
# 1. Clone the repository
git clone https://github.com/alankolett/ComputeMesh.git
cd ComputeMesh

# 2. (Optional) copy safe placeholder env file
cp .env.example .env

# 3. Build and start PostgreSQL, Redis, Hardhat, FastAPI backend, 5 workers, and React UI
docker compose up -d --build

# 4. Verify all services are healthy
docker compose ps
curl http://localhost:8000/api/health
```

Open:
- **Dashboard Console**: http://localhost:5173
- **FastAPI Swagger Docs**: http://localhost:8000/docs
- **Hardhat JSON-RPC**: http://localhost:8545

---

## Dashboard Preview

![ComputeMesh Control Plane Overview](docs/screenshots/overview.png)

---

## Run the Flagship 100-Task Failure-Recovery Demo

Click **Launch Flagship Demo** in the dashboard (or run `make demo`):

```bash
curl -s -X POST http://localhost:8000/api/demo/run | jq .
```

Verified local execution results (see [`docs/benchmarks.md`](docs/benchmarks.md)):
- **100 / 100** `edge_detect` tasks completed in **7.48 s** (**13.37 tasks/s**)
- **Automatic recovery**: `worker-4` missed heartbeats; unfinished task `#32` was requeued and completed cleanly by a healthy worker
- **Dual-worker verification**: 8/8 sampled tasks matched canonical SHA-256 (`0` mismatches); separate live tamper-injection test confirmed mismatch detection → automatic 3rd-worker `reverified_match`
- **Hardhat on-chain commit**: confirmed in block `#2` (`ComputeMeshRegistry`, `1200` simulated credits)

See [`docs/demo.md`](docs/demo.md) for the full walkthrough including real `docker stop` worker kills and tamper testing.

---

## Running Automated Tests

All four test suites run cleanly (`make test`):

| Suite | Command | Result |
| --- | --- | --- |
| Solidity (`ComputeMeshRegistry`) | `docker compose run --rm --no-deps hardhat npx hardhat test` | **4 / 4 passing** |
| Backend (FastAPI, recovery, verification, security) | `make test-backend` | **9 / 9 passing** |
| Worker (determinism, tamper, allowlist) | `make test-worker` | **9 / 9 passing** |
| Frontend (React components & navigation) | `cd frontend && npm test` | **3 / 3 passing** |

---

## Project Structure

```text
ComputeMesh/
├── docker-compose.yml          # Full 10-container local stack
├── .env.example                # Safe placeholder env configuration
├── Makefile                    # Up/down/test/demo shortcuts
├── contracts/                  # Solidity 0.8.24 + Hardhat node + deploy + tests
├── backend/                    # FastAPI + SQLAlchemy 2.0 + Alembic + Redis/RQ + Web3 + SQS/Lambda adapters
├── worker/                     # Non-root Docker worker daemon + deterministic Pillow kernels + tests
├── frontend/                   # React 18 + TypeScript + Vite + Tailwind + Recharts + Nginx + Vitest
├── infra/aws/                  # Optional AWS Lambda handler + CloudFormation template
└── docs/                       # Architecture, demo, benchmarks, security, AWS, feature matrix
```

---

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — System design, data flows, and state machines
- [`docs/demo.md`](docs/demo.md) — Flagship 100-task demo, real container kill test, and tamper walkthrough
- [`docs/benchmarks.md`](docs/benchmarks.md) — Real measured throughput & latency results
- [`docs/security.md`](docs/security.md) — Threat model and implemented mitigations
- [`docs/aws-deployment.md`](docs/aws-deployment.md) — Optional AWS SQS + Lambda setup and estimated costs
- [`docs/feature-matrix.md`](docs/feature-matrix.md) — Transparent list of implemented, simulated, and future features

---

## Troubleshooting

- **Workers show `offline` after backend restart**: Workers automatically retry registration on 404 or restart; allow 2–4 seconds for heartbeats to refresh.
- **Port already in use (`5173`, `8000`, or `8545`)**: Stop conflicting local services or edit port mappings in `docker-compose.yml`.
- **Reset local database / blockchain state**: Run `docker compose down -v && docker compose up -d --build`.
- **Blockchain shows `OFFLINE`**: Confirm `docker compose ps` shows `computemesh-hardhat` healthy and `/shared/contracts/deployment.json` exists inside the shared volume.