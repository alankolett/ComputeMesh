# Security Model & Threat Analysis

| Threat | Mitigation Implemented in ComputeMesh |
| --- | --- |
| **Arbitrary Code Execution (RCE)** | Only 7 allowlisted deterministic image kernels (`grayscale`, `edge_detect`, `gaussian_blur`, `invert`, `sharpen`, `threshold`, `emboss`) are accepted. Unknown `task_type` values return HTTP `400`. Unknown parameter keys (e.g., `cmd`, `script`) are silently stripped. |
| **Container Escape / Privilege Escalation** | Worker containers run as non-root `workeruser`, apply `no-new-privileges:true`, and enforce `cpus: 0.75` and `mem_limit: 512m`. The backend **never** mounts `/var/run/docker.sock`. |
| **Worker Impersonation / Spoofed Completions** | Internal worker routes (`/api/workers/register`, `/api/workers/*/heartbeat`, `/api/tasks/*/claim`, `/result`, `/fail`) require constant-time HMAC validation of `X-Worker-Secret`. |
| **Replayed / Duplicate Completion Rewards** | Every claimed task issues a unique `attempt_token`. Late results from replaced workers are rejected as `stale_rejected`. Duplicate submissions for completed tasks are rejected as `duplicate_rejected`. On-chain `ComputeMeshRegistry` reverts duplicate `jobId` records with `DuplicateJobRecord`. |
| **Byzantine / Corrupted Worker Output** | Sampled tasks are re-executed independently by a distinct worker. Canonical raw-pixel SHA-256 hashes must match exactly; mismatches emit `verification_mismatch` events and trigger automatic third-worker re-verification. |
| **Secret Leakage** | `.env`, `*.pem`, `*.key`, and `contracts/deployments/` are excluded in `.gitignore`. `.env.example` contains only safe placeholder values. |
| **Password Storage** | Seeded operator password uses salted PBKDF2-HMAC-SHA256 (120,000 iterations) with constant-time verification. |

## Production Hardening Recommendations
- Replace shared `X-Worker-Secret` with per-worker mTLS certificates or short-lived signed JWTs.
- Put FastAPI behind TLS termination with rate limiting and RBAC-enforced operator authentication on mutation endpoints.
- Use AWS Secrets Manager / KMS or Hardware Security Modules (HSM) for blockchain recorder keys instead of plaintext environment variables.
