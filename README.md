<div align="center">

# ComputeMesh

**Fault-tolerant distributed computing fabric with Dockerized workers, deterministic SHA-256 verification, real-time telemetry, and an immutable Solidity audit ledger.**

![Tests](https://img.shields.io/badge/tests-25%2F25%20passing-10b981?style=flat-square)
![Backend](https://img.shields.io/badge/FastAPI-Python%203.12-0ea5e9?style=flat-square)
![Frontend](https://img.shields.io/badge/React%2018-TypeScript%20%2B%20Vite-38bdf8?style=flat-square)
![Queue](https://img.shields.io/badge/Redis%20%2B%20RQ-SQS%20ready-f59e0b?style=flat-square)
![Chain](https://img.shields.io/badge/Solidity%200.8.24-Hardhat-64748b?style=flat-square)
![Docker](https://img.shields.io/badge/Docker%20Compose-10%20services-2496ed?style=flat-square)

[Quick Start](#quick-start) · [Flagship Demo](#flagship-100-task-failure-recovery-demo) · [Architecture](#architecture) · [Benchmarks](#verified-benchmarks) · [Docs](#documentation)

</div>

---

<p align="center">
  <img src="docs/screenshots/overview.png" alt="ComputeMesh Control Plane Overview" width="100%" />
</p>

## Why ComputeMesh?

ComputeMesh is a working, end-to-end distributed compute prototype built to demonstrate real systems engineering — not mockups or static dashboards:

- **Submit once, recover automatically**: Workloads split into chunks on **Redis + RQ** and run across **5 isolated non-root Docker workers**. When a worker misses heartbeats (simulated disconnect *or* `docker stop`), unfinished tasks are cancelled in RQ, backed off exponentially, and reassigned to healthy nodes with **zero duplicate credits**.
- **Verify untrusted workers**: Every approved image kernel executes deterministically and hashes canonical raw pixel bytes (`CM1` format). Sampled tasks run independently on a second worker; hash mismatches trigger an audit event and **automatic third-worker tie-breaker re-verification**.
- **Separate execution from proof**: Heavy job state, task previews, and failure logs live off-chain in **PostgreSQL**. Only the compact job completion proof (`jobId`, canonical `outputHash`, counts, timestamp, and simulated credits) commits to **`ComputeMeshRegistry.sol`** on Hardhat, where duplicate `jobId` submissions revert on-chain.
- **Swap local for cloud**: Clean `QueueAdapter` + `AWSLambdaAdapter` interfaces let you run locally with zero AWS credentials today or point to **AWS SQS + DLQ + Lambda** tomorrow using the included CloudFormation stack.

> **Simulated Credits Disclaimer:** Credits tracked in PostgreSQL and `ComputeMeshRegistry.sol` are integer accounting units for a local prototype — **not** cryptocurrency or a payment system.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TS Console<br/>(Nginx :5173 / Vercel)"] <-->|"REST + WebSocket"| API["FastAPI Control Plane<br/>(:8000)"]
    API <--> DB[("PostgreSQL 16<br/>Off-Chain State")]
    API --> Q["Queue Adapter<br/>Redis + RQ (default) · AWS SQS (opt)"]
    Q --> W1["worker-1<br/>non-root Docker"]
    Q --> W2["worker-2<br/>non-root Docker"]
    Q --> W3["worker-3<br/>non-root Docker"]
    Q --> W4["worker-4<br/>non-root Docker"]
    Q --> W5["worker-5<br/>non-root Docker"]
    W1 & W2 & W3 & W4 & W5 -->|"HMAC Heartbeats + SHA-256"| API
    API -->|"Canonical Proof Hash"| CHAIN["Hardhat Local Chain<br/>ComputeMeshRegistry.sol"]
```

Deep dive: [`docs/architecture.md`](docs/architecture.md) · Security model: [`docs/security.md`](docs/security.md)

---

## Control Plane Console (8 Views)

| View | What It Shows |
| --- | --- |
| **Overview** | Flagship 100-task pipeline stepper, KPI cards with live micro-bars, real load-balance bar, WebSocket event stream, `⌘K` Command Palette |
| **Live Topology** | Interactive SVG service map with radial CPU rings, concurrency slot pips, animated packet routing, and slide-in node inspector drawer |
| **Job Explorer** | Job submission modal (allowlisted kernels only), filter pills, interactive task chunk heatmap, cancellation, and downloadable JSON report |
| **Task Details** | Canonical SHA-256 hash inspector, processed PNG output preview, full submission/attempt audit (including rejected duplicates/stale attempts) |
| **Failure Lab** | Controlled timed/indefinite disconnect & reconnect buttons for every worker + filterable recovery audit timeline |
| **Verification** | Byte-level SHA-256 diff highlighting comparing primary vs verifier outputs + one-click **Inject Tamper** trigger |
| **Blockchain Ledger** | Merkle proof bridge diagram, live Hardhat block/contract status, copyable tx hashes, side-by-side **On-Chain vs Off-Chain** JSON diff |
| **Benchmarks** | Measured throughput, avg vs p95 latency, and per-worker distribution charts persisted from real completed runs |

Designed to work cleanly on **desktop and mobile** (collapsible navigation drawer + responsive layouts + `⌘K` / `Ctrl+K` quick actions).

---

## Quick Start

```bash
git clone https://github.com/alankolett/ComputeMesh.git
cd ComputeMesh
cp .env.example .env

# Build and start all 10 containers (Postgres, Redis, Hardhat, FastAPI, 5 workers, React UI)
docker compose up -d --build

# Check service health
docker compose ps
curl http://localhost:8000/api/health
```

| Service | URL |
| --- | --- |
| **Web Console** | http://localhost:5173 |
| **FastAPI Docs (Swagger)** | http://localhost:8000/docs |
| **Hardhat JSON-RPC** | http://localhost:8545 |

---

## Flagship 100-Task Failure-Recovery Demo

Run with one click (**Launch Flagship Demo**) or via CLI:

```bash
make demo
# or:
curl -s -X POST http://localhost:8000/api/demo/run | jq .
```

**Verified local execution run:**
- **100 / 100** `edge_detect` tasks completed in **7.48 s** (**13.37 tasks/s**)
- **Worker distribution**: `worker-5`: 26 · `worker-3`: 25 · `worker-1`: 24 · `worker-2`: 20 · `worker-4`: 5 *(disconnected mid-flight)*
- **Automatic recovery**: `worker-4` missed heartbeats → task `#32` cancelled in RQ, backed off, reassigned, and completed cleanly
- **Dual-worker verification**: `8 / 8` sampled tasks matched canonical SHA-256 (`0` mismatches); separate live tamper-injection test flagged the 1-bit flip and auto-resolved via 3rd-worker `reverified_match`
- **On-chain commit**: confirmed in Hardhat block `#2` (`1200` simulated credits, duplicate submission returned existing tx with zero extra credits)

Step-by-step guide (including `docker stop` real container kill test): [`docs/demo.md`](docs/demo.md)

---

## Verified Benchmarks

Real measurements from local Docker Compose (`5` workers × `2` slots = `10` concurrent executors, `cpus: 0.75`, `mem_limit: 512m`):

| Workload | Tasks | Workers | Wall Clock | Throughput | Avg Latency | p95 Latency | Recovered |
| --- | ---: | :---: | ---: | ---: | ---: | ---: | ---: |
| Flagship Demo (`edge_detect`, 320ms pacing) | 100 | 5 → 4 | 7.48 s | **13.37 t/s** | 335.04 ms | 345.12 ms | 1 |
| Steady State (`grayscale`) | 50 | 5 | 1.55 s | **32.16 t/s** | 12.44 ms | 17.33 ms | 0 |
| Batch Filter (`invert`) | 20 | 5 | 0.69 s | **28.92 t/s** | 12.87 ms | 19.42 ms | 0 |

Details: [`docs/benchmarks.md`](docs/benchmarks.md)

---

## Automated Tests (`25 / 25` passing)

```bash
# Run Solidity smart contract tests
docker compose run --rm --no-deps hardhat npx hardhat test   # 4 / 4

# Run FastAPI backend tests (lifecycle, recovery, verification, security)
make test-backend                                          # 9 / 9

# Run worker determinism & tamper tests
make test-worker                                           # 9 / 9

# Run React + Vitest UI tests
cd frontend && npm test                                    # 3 / 3
```

---

## Deploying the Frontend on Vercel

A ready-to-use [`frontend/vercel.json`](frontend/vercel.json) is included.

1. Import `alankolett/ComputeMesh` on [vercel.com](https://vercel.com/new) and set **Root Directory** to `frontend`.
2. Framework preset auto-detects **Vite** (`npm run build` → `dist`).
3. Optional: set `VITE_API_BASE_URL` and `VITE_WS_URL` to point at a hosted FastAPI backend.

> **Architecture Note:** Vercel hosts the React + TypeScript dashboard only. The backend control plane, PostgreSQL, Redis + RQ, five Docker workers, and local Hardhat chain run via `docker compose up -d --build` (or separately hosted container services).

---

## Repository Layout

```text
ComputeMesh/
├── docker-compose.yml       # 10-container local cluster stack
├── .env.example             # Safe env placeholder template (no secrets)
├── Makefile                 # Up / down / test / demo shortcuts
├── contracts/               # Solidity 0.8.24 + Hardhat node + deploy + tests
├── backend/                 # FastAPI + SQLAlchemy 2.0 + Alembic + Redis/RQ + Web3 + AWS adapters
├── worker/                  # Isolated non-root Docker worker + deterministic Pillow kernels
├── frontend/                # React 18 + TypeScript + Vite + Tailwind + Recharts + Vercel config
├── infra/aws/               # Optional SQS + DLQ + Lambda CloudFormation stack & handler
└── docs/                    # Architecture, demo, benchmarks, security, AWS, feature matrix
```

## Documentation

| Guide | Summary |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | System design, queues, and fault-recovery state machine |
| [`docs/demo.md`](docs/demo.md) | Flagship 100-task demo, `docker stop` kill test, and tamper injection |
| [`docs/benchmarks.md`](docs/benchmarks.md) | Measured cluster throughput, p50/p95 latency, and worker load balance |
| [`docs/security.md`](docs/security.md) | Threat model, HMAC auth, allowlisting, and hardening notes |
| [`docs/aws-deployment.md`](docs/aws-deployment.md) | Optional AWS SQS + Lambda setup, IAM roles, and cost estimate |
| [`docs/feature-matrix.md`](docs/feature-matrix.md) | Transparent breakdown of implemented, simulated, and future features |

## License

MIT — built for engineering showcase, portfolio, and technical interview review.