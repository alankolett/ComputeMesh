# Performance Benchmark Results

All metrics below were recorded from **live local execution** on Docker Compose (5 non-root Python worker containers, `cpus: 0.75`, `mem_limit: 512m`, `WORKER_CONCURRENCY=2` = 10 total execution slots, Redis + RQ broker, PostgreSQL 16, Hardhat local chain).

| Workload | Task Type | Total Tasks | Workers | Wall Clock | Throughput | Avg Latency | p95 Latency | Retries Recovered | Fault Injected |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flagship Demo | `edge_detect` (320ms demo pacing) | 100 | 5 → 4 | 7.48 s | **13.37 tasks/s** | 335.04 ms | 345.12 ms | **1** (`worker-4`) | Yes |
| Steady State Benchmark | `grayscale` | 50 | 5 | 1.55 s | **32.16 tasks/s** | 12.44 ms | 17.33 ms | 0 | No |
| Batch Invert Filter | `invert` | 20 | 5 | 0.69 s | **28.92 tasks/s** | 12.87 ms | 19.42 ms | 0 | No |

### Notes
- The flagship demo intentionally includes a `320 ms` per-task compute pacing sleep inside `worker/tasks.py` so real-time topology animations, live task routing, and mid-flight worker disconnect recovery are clearly observable.
- Steady-state `grayscale` and `invert` runs execute with zero artificial sleep and reflect real Pillow image synthesis, filtering, canonical raw-pixel SHA-256 hashing, thumbnail encoding, and FastAPI/PostgreSQL round-trips.
- Every completed job automatically persists a `benchmark_runs` record queried by the **Benchmarks** dashboard page.

### Worker Distribution (Flagship 100-Task Demo)
- `worker-5`: 26 tasks
- `worker-3`: 25 tasks
- `worker-1`: 24 tasks
- `worker-2`: 20 tasks
- `worker-4`: 5 tasks *(disconnected mid-flight; unfinished task #32 recovered and reassigned automatically)*
