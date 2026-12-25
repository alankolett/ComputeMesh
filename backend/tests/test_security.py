from __future__ import annotations

from app.adapters.lambda_adapter import AWSLambdaAdapter
from app.security import sanitize_task_parameters


def test_worker_endpoint_rejects_missing_secret(client):
    resp = client.post("/api/workers/register", json={"name": "rogue-worker"})
    assert resp.status_code == 401


def test_worker_endpoint_rejects_wrong_secret(client):
    resp = client.post(
        "/api/workers/register",
        json={"name": "rogue-worker"},
        headers={"X-Worker-Secret": "wrong-secret"},
    )
    assert resp.status_code == 401


def test_parameter_sanitization_drops_unknown_keys():
    clean = sanitize_task_parameters(
        "gaussian_blur",
        {"radius": 999, "cmd": "rm -rf /", "script": "import os"},
    )
    assert clean == {"radius": 8}
    assert "cmd" not in clean
    assert "script" not in clean


def test_aws_lambda_adapter_disabled_by_default():
    adapter = AWSLambdaAdapter(function_name="", enabled=False)
    assert adapter.is_configured() is False
    status = adapter.status()
    assert status["enabled"] is False


def test_contracts_url_binding_precedence(monkeypatch):
    from app.config import Settings

    s = Settings(hardhat_rpc_url="http://hardhat:8545")
    monkeypatch.delenv("CONTRACTS_URL", raising=False)
    assert s.resolved_hardhat_rpc_url == "http://hardhat:8545"

    monkeypatch.setenv("CONTRACTS_URL", "https://contracts-internal.vercel.local/")
    assert s.resolved_hardhat_rpc_url == "https://contracts-internal.vercel.local"


def test_vercel_env_disables_background_monitor(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("VERCEL", "1")
    s = Settings(app_env="production")
    assert s.should_run_heartbeat_monitor is False

    s_opt_in = Settings(app_env="production", heartbeat_monitor_enabled=True)
    assert s_opt_in.should_run_heartbeat_monitor is True
