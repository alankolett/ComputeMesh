from __future__ import annotations

import hmac
import os
import sys
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tasks import APPROVED_TASKS, execute_image_task

WORKER_SHARED_SECRET = os.getenv("WORKER_SHARED_SECRET", "dev-local-worker-secret-change-in-prod")

app = FastAPI(
    title="ComputeMesh Worker Service",
    version="1.0.0",
    description="Internal deterministic image-processing worker endpoint for Vercel Services.",
)


class ExecuteRequest(BaseModel):
    task_type: str
    payload: dict[str, Any] = Field(default_factory=dict)
    inject_tamper: bool = False


def _verify_secret(x_worker_secret: str | None) -> None:
    if not WORKER_SHARED_SECRET:
        return
    if not x_worker_secret or not hmac.compare_digest(x_worker_secret, WORKER_SHARED_SECRET):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing worker authentication secret.",
        )


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "worker",
        "mode": "http-service",
        "supported_tasks": sorted(APPROVED_TASKS),
    }


@app.post("/execute")
def execute(
    req: ExecuteRequest,
    x_worker_secret: str | None = Header(default=None, alias="X-Worker-Secret"),
) -> dict[str, Any]:
    _verify_secret(x_worker_secret)
    if req.task_type not in APPROVED_TASKS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported task_type '{req.task_type}'. Allowed: {sorted(APPROVED_TASKS)}",
        )
    return execute_image_task(
        task_type=req.task_type,
        payload=req.payload,
        inject_tamper=req.inject_tamper,
    )
