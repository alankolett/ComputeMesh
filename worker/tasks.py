from __future__ import annotations

import base64
import hashlib
import io
import os
import random
import time
from typing import Any

from PIL import Image, ImageDraw, ImageFilter, ImageOps

APPROVED_TASKS = frozenset(
    {"grayscale", "edge_detect", "gaussian_blur", "invert", "sharpen", "threshold", "emboss"}
)


def generate_deterministic_image(seed_str: str, task_index: int, width: int = 256, height: int = 256) -> Image.Image:
    """Create a repeatable, rich synthetic image frame from (seed, task_index).

    Zero external downloads or filesystem state are required, guaranteeing
    identical input pixels across every Docker worker and AWS Lambda.
    """
    digest = hashlib.sha256(f"{seed_str}:{task_index}".encode("utf-8")).digest()
    rng = random.Random(int.from_bytes(digest[:8], "big"))

    base_r = rng.randint(15, 70)
    base_g = rng.randint(25, 95)
    base_b = rng.randint(45, 130)
    img = Image.new("RGB", (width, height), (base_r, base_g, base_b))
    draw = ImageDraw.Draw(img)

    # Diagonal color bands
    for band in range(0, width + height, 24):
        c = (
            (base_r + band) % 256,
            (base_g + band // 2) % 256,
            (base_b + band // 3) % 256,
        )
        draw.line([(band, 0), (0, band)], fill=c, width=6)

    # Deterministic geometric shapes for sharp edge/blur/emboss verification
    for _ in range(10):
        x0 = rng.randint(0, width - 32)
        y0 = rng.randint(0, height - 32)
        x1 = min(width - 1, x0 + rng.randint(20, max(24, width // 3)))
        y1 = min(height - 1, y0 + rng.randint(20, max(24, height // 3)))
        color = (rng.randint(80, 250), rng.randint(80, 250), rng.randint(80, 250))
        shape = rng.randint(0, 2)
        if shape == 0:
            draw.rectangle([x0, y0, x1, y1], fill=color, outline=(240, 245, 255), width=2)
        elif shape == 1:
            draw.ellipse([x0, y0, x1, y1], fill=color, outline=(15, 20, 30), width=2)
        else:
            mx = (x0 + x1) // 2
            draw.polygon([(mx, y0), (x1, y1), (x0, y1)], fill=color, outline=(255, 255, 255))

    return img


def apply_task_filter(img: Image.Image, task_type: str, params: dict[str, Any]) -> Image.Image:
    if task_type not in APPROVED_TASKS:
        raise ValueError(f"Unapproved task type: {task_type}")

    if task_type == "grayscale":
        return ImageOps.grayscale(img).convert("RGB")
    if task_type == "edge_detect":
        gain = max(1, min(int(params.get("gain", 1)), 4))
        edges = img.convert("L").filter(ImageFilter.FIND_EDGES)
        if gain > 1:
            edges = edges.point(lambda p: min(255, p * gain))
        return edges.convert("RGB")
    if task_type == "gaussian_blur":
        radius = max(1, min(int(params.get("radius", 2)), 8))
        return img.filter(ImageFilter.GaussianBlur(radius=radius))
    if task_type == "invert":
        return ImageOps.invert(img)
    if task_type == "sharpen":
        return img.filter(ImageFilter.SHARPEN).filter(ImageFilter.UnsharpMask(radius=2, percent=140, threshold=3))
    if task_type == "threshold":
        cutoff = max(1, min(int(params.get("cutoff", 128)), 254))
        return img.convert("L").point(lambda p: 255 if p >= cutoff else 0).convert("RGB")
    if task_type == "emboss":
        return img.filter(ImageFilter.EMBOSS)
    raise ValueError(f"Unhandled task type: {task_type}")


def execute_image_task(
    task_type: str,
    payload: dict[str, Any],
    inject_tamper: bool = False,
) -> dict[str, Any]:
    """Run an approved deterministic image-processing task and return canonical hash + preview."""
    start = time.perf_counter()

    seed = str(payload.get("seed", "computemesh-seed"))
    task_index = int(payload.get("task_index", 0))
    width = max(64, min(int(payload.get("width", 256)), 1024))
    height = max(64, min(int(payload.get("height", 256)), 1024))
    params = dict(payload.get("parameters") or {})

    src = generate_deterministic_image(seed, task_index, width, height)
    out = apply_task_filter(src, task_type, params)

    # Canonical pixel payload eliminates PNG metadata/compression nondeterminism across platforms.
    raw = bytearray(out.tobytes())
    was_tampered = False
    if inject_tamper and raw:
        # Deliberately flip one pixel channel bit to simulate silent data corruption.
        raw[len(raw) // 2] ^= 0xFF
        was_tampered = True

    header = f"CM1|{out.mode}|{out.width}x{out.height}|".encode("ascii")
    canonical_bytes = header + bytes(raw)
    output_hash = hashlib.sha256(canonical_bytes).hexdigest()

    # Optional realistic compute pacing for local Docker demos so live topology animations
    # and mid-flight worker failure recovery are clearly observable in real time.
    if payload.get("is_demo") and not os.getenv("VERCEL"):
        time.sleep(0.32)

    # Generate small PNG preview thumbnail for Task Inspector UI
    preview = out.copy()
    preview.thumbnail((128, 128))
    buf = io.BytesIO()
    preview.save(buf, format="PNG", optimize=True)
    preview_b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    elapsed_ms = (time.perf_counter() - start) * 1000.0
    return {
        "output_hash": output_hash,
        "execution_duration_ms": round(elapsed_ms, 2),
        "output_size_bytes": len(canonical_bytes),
        "preview_png_b64": preview_b64,
        "was_tampered": was_tampered,
        "output_metadata": {
            "width": out.width,
            "height": out.height,
            "mode": out.mode,
            "task_type": task_type,
            "canonical_format": "CM1-raw-pixels-sha256",
        },
    }
