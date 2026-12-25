from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Any

from fastapi import Header, HTTPException, status

from app.config import get_settings

# Approved deterministic image-processing workloads ONLY.
# Arbitrary code execution is strictly forbidden.
APPROVED_TASK_TYPES: dict[str, dict[str, Any]] = {
    "grayscale": {
        "label": "Grayscale (BT.601)",
        "description": "Deterministic luminance conversion using integer-scaled BT.601 coefficients.",
        "default_params": {},
        "simulated_credits": 10,
    },
    "edge_detect": {
        "label": "Edge Detection (3x3 Kernel)",
        "description": "Deterministic discrete Laplacian edge filter for feature extraction.",
        "default_params": {"gain": 1},
        "simulated_credits": 12,
    },
    "gaussian_blur": {
        "label": "Box/Gaussian Blur",
        "description": "Deterministic separable smoothing convolution.",
        "default_params": {"radius": 2},
        "simulated_credits": 12,
    },
    "invert": {
        "label": "Color Invert",
        "description": "Bitwise RGB channel inversion (255 - c).",
        "default_params": {},
        "simulated_credits": 8,
    },
    "sharpen": {
        "label": "Sharpen + Resize",
        "description": "Deterministic unsharp convolution kernel with fixed lanczos/bilinear bounds.",
        "default_params": {},
        "simulated_credits": 14,
    },
    "threshold": {
        "label": "Binary Threshold",
        "description": "Deterministic monochrome segmentation at a fixed luminance cutoff.",
        "default_params": {"cutoff": 128},
        "simulated_credits": 9,
    },
    "emboss": {
        "label": "Emboss Relief",
        "description": "Directional 3x3 emboss convolution matrix.",
        "default_params": {},
        "simulated_credits": 12,
    },
}


def validate_task_type(task_type: str) -> str:
    if task_type not in APPROVED_TASK_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported task_type '{task_type}'. Allowed: {sorted(APPROVED_TASK_TYPES.keys())}",
        )
    return task_type


def sanitize_task_parameters(task_type: str, params: dict[str, Any] | None) -> dict[str, Any]:
    """Allow only explicitly validated numeric parameters per approved task type."""
    if not params:
        return dict(APPROVED_TASK_TYPES[task_type]["default_params"])
    clean: dict[str, Any] = {}
    if task_type == "gaussian_blur":
        radius = int(params.get("radius", 2))
        clean["radius"] = max(1, min(radius, 8))
    elif task_type == "threshold":
        cutoff = int(params.get("cutoff", 128))
        clean["cutoff"] = max(1, min(cutoff, 254))
    elif task_type == "edge_detect":
        gain = int(params.get("gain", 1))
        clean["gain"] = max(1, min(gain, 4))
    # Any unknown parameter keys (e.g., code, cmd, script, url) are dropped intentionally.
    return clean


def hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, salt, expected = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        computed = hash_password(password, salt).split("$", 2)[2]
        return hmac.compare_digest(computed, expected)
    except ValueError:
        return False


def create_session_token(user_id: str, email: str) -> str:
    settings = get_settings()
    payload = f"{user_id}:{email}:{secrets.token_hex(8)}"
    sig = hmac.new(settings.api_secret_key.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_worker_secret(x_worker_secret: str | None = Header(default=None, alias="X-Worker-Secret")) -> None:
    """Validate internal worker callbacks against shared secret (constant-time compare)."""
    settings = get_settings()
    if not settings.worker_shared_secret:
        return
    if not x_worker_secret or not hmac.compare_digest(x_worker_secret, settings.worker_shared_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing worker authentication secret.",
        )


def compute_attempt_token(task_id: str, attempt_number: int) -> str:
    settings = get_settings()
    msg = f"{task_id}:{attempt_number}:{secrets.token_hex(8)}"
    return hmac.new(settings.worker_shared_secret.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256).hexdigest()[:32]


def compute_job_output_hash(task_hashes: list[tuple[int, str]]) -> str:
    """Deterministic Merkle-like aggregation hash over sorted (task_index, sha256) pairs."""
    lines = [f"{idx}:{h}" for idx, h in sorted(task_hashes, key=lambda x: x[0])]
    canonical = "\n".join(lines).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()
