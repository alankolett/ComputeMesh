# Feature Matrix: Implemented vs Simulated vs Future

Transparency is critical for technical portfolio and interview review.

## Fully Implemented (Real Execution)
- Chunked job submission, tracking, cancellation, and downloadable JSON execution reports.
- PostgreSQL persistence with UUID primary keys, foreign keys, indexes, and Alembic migrations (`0001_initial_schema`).
- Redis + RQ task queue with live registry depth metrics (`queued`, `started`, `scheduled`, `failed`, `finished`).
- Five independent Dockerized worker containers running as non-root users with CPU/memory resource limits.
- Worker registration, periodic heartbeats, CPU/RSS reporting, and real-time WebSocket + SSE telemetry.
- Automatic missed-heartbeat failure detection, bounded exponential backoff, and unfinished task reassignment.
- Idempotent completion ingestion blocking stale attempts and duplicate credit allocations.
- Deterministic Pillow image processing with canonical raw-pixel SHA-256 hashing.
- Independent dual-worker verification, mismatch flagging, and automatic third-worker re-verification.
- `ComputeMeshRegistry.sol` deployed on a live local Hardhat chain with Web3.py integration and duplicate-job revert protection.
- Complete 8-page React + TypeScript + Tailwind dark infrastructure console with live SVG topology routing.
- Automated test suites across Solidity (Hardhat), FastAPI (Pytest), Worker (Pytest), and React (Vitest).

## Simulated (Explicitly Scoped for Local Prototype)
- **Simulated Credits**: Integer accounting units stored in Postgres and on-chain — **not** real cryptocurrency, fiat billing, or tokenomics.
- **Controlled Worker Disconnect**: Redis pub/sub signal pauses a live worker's heartbeats and drops in-flight tasks without needing `docker.sock` access (real `docker stop` triggers the identical recovery path).
- **Procedural Input Images**: Deterministic synthetic frames generated from `(seed, task_index)` so no external image buckets or downloads are required.
- **Tamper Injection**: Optional single-byte flip on a verification run to demonstrate hash-mismatch detection end to end.
- **Local Hardhat Blockchain**: Ephemeral dev chain (`chainId: 31337`) using unlocked local dev account #0 when `BLOCKCHAIN_PRIVATE_KEY` is blank.

## Future Roadmap / Optional Adapters
- **AWS SQS + Lambda**: Production-ready adapter code and CloudFormation template included; disabled by default so no paid cloud resources are provisioned.
- **Object Storage Uploads**: Presigned S3/MinIO uploads for user-supplied image batches.
- **Operator Auth Enforcement**: Full OAuth2/JWT RBAC middleware protecting all dashboard mutation routes.
- **Kubernetes / Autoscaling**: HPA/KEDA worker scaling driven by queue depth.
