from __future__ import annotations

import pytest

from tasks import APPROVED_TASKS, execute_image_task


@pytest.mark.parametrize("task_type", sorted(APPROVED_TASKS))
def test_task_determinism(task_type: str):
    payload = {"seed": "determinism-seed", "task_index": 7, "width": 128, "height": 128, "parameters": {}}
    r1 = execute_image_task(task_type, payload)
    r2 = execute_image_task(task_type, payload)
    assert r1["output_hash"] == r2["output_hash"]
    assert len(r1["output_hash"]) == 64
    assert r1["preview_png_b64"]


def test_tamper_changes_sha256_hash():
    payload = {"seed": "tamper-seed", "task_index": 3, "width": 128, "height": 128, "parameters": {}}
    clean = execute_image_task("edge_detect", payload, inject_tamper=False)
    tampered = execute_image_task("edge_detect", payload, inject_tamper=True)
    assert clean["output_hash"] != tampered["output_hash"]
    assert tampered["was_tampered"] is True


def test_unapproved_task_rejected():
    with pytest.raises(ValueError):
        execute_image_task("arbitrary_python", {"seed": "x"})
