from __future__ import annotations

import json
import os
import urllib.request
from typing import Any

# Note: Package worker/tasks.py alongside this handler in Lambda deployment zip/container.
from tasks import execute_image_task


def handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Optional AWS Lambda handler for burst execution of ComputeMesh approved tasks.

    Supports both direct Lambda invocation and SQS event source mapping.
    """
    records = event.get("Records")
    if records:
        results = []
        for record in records:
            envelope = json.loads(record["body"])
            results.append(_run_single(envelope))
        return {"processed": len(results), "results": results}
    return _run_single(event)


def _run_single(envelope: dict[str, Any]) -> dict[str, Any]:
    task_type = str(envelope["task_type"])
    payload = dict(envelope.get("payload") or {})
    result = execute_image_task(task_type=task_type, payload=payload, inject_tamper=False)

    callback_url = os.getenv("COMPUTEMESH_CALLBACK_URL")
    worker_secret = os.getenv("WORKER_SHARED_SECRET")
    if callback_url and worker_secret and envelope.get("task_id"):
        body = json.dumps(
            {
                "worker_id": "aws-lambda",
                "worker_name": "aws-lambda",
                "output_hash": result["output_hash"],
                "execution_duration_ms": result["execution_duration_ms"],
                "output_size_bytes": result["output_size_bytes"],
                "output_metadata": result["output_metadata"],
                "submission_role": "primary",
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            f"{callback_url.rstrip('/')}/api/tasks/{envelope['task_id']}/result",
            data=body,
            headers={"Content-Type": "application/json", "X-Worker-Secret": worker_secret},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            resp.read()

    return result
