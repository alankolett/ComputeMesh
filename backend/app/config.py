from __future__ import annotations

import os
from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "sqlite:///./computemesh.db"
    queue_backend: str = "redis"  # "redis" | "sqs"
    redis_url: str = "redis://localhost:6379/0"
    rq_queue_name: str = "computemesh"

    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"
    api_secret_key: str = "dev-local-only-secret-change-in-prod"
    worker_shared_secret: str = "dev-local-worker-secret-change-in-prod"

    seed_admin_email: str = "admin@computemesh.local"
    seed_admin_password: str = "computemesh-local-admin"

    heartbeat_monitor_enabled: bool | None = None
    heartbeat_interval_seconds: float = 2.0
    heartbeat_timeout_seconds: float = 6.0
    monitor_poll_interval_seconds: float = 1.5
    max_task_retries: int = 3
    retry_backoff_base_seconds: float = 1.5
    task_timeout_seconds: int = 30
    verification_sample_rate: float = 0.10
    simulated_credit_rate_per_task: int = 10

    blockchain_enabled: bool = True
    # Injected at runtime by Vercel Services bindings.
    contracts_url: str = ""
    worker_url: str = ""
    hardhat_rpc_url: str = "http://hardhat:8545"
    chain_id: int = 31337
    deployment_info_path: str = "/shared/contracts/deployment.json"
    blockchain_private_key: str = ""

    aws_region: str = "us-east-1"
    aws_sqs_queue_url: str = ""
    aws_sqs_dlq_url: str = ""
    aws_lambda_enabled: bool = False
    aws_lambda_function_name: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_database_url(self) -> str:
        env_url = (os.getenv("DATABASE_URL") or "").strip()
        if env_url:
            return env_url
        cfg_url = (self.database_url or "").strip()
        if os.getenv("VERCEL") and (not cfg_url or cfg_url == "sqlite:///./computemesh.db"):
            return "sqlite:////tmp/computemesh.db"
        return cfg_url or "sqlite:///./computemesh.db"

    @property
    def resolved_queue_backend(self) -> str:
        explicit = (os.getenv("QUEUE_BACKEND") or "").strip()
        if explicit:
            return explicit.lower()
        redis_url = (os.getenv("REDIS_URL") or "").strip()
        if os.getenv("VERCEL") and not redis_url:
            return "vercel"
        return (self.queue_backend or "redis").lower()

    @property
    def resolved_worker_url(self) -> str:
        bound = os.getenv("WORKER_URL") or self.worker_url
        return bound.rstrip("/")

    @property
    def resolved_hardhat_rpc_url(self) -> str:
        # Read runtime-injected CONTRACTS_URL first (Vercel Services binding), then configured fallback.
        bound = os.getenv("CONTRACTS_URL") or self.contracts_url
        return (bound or self.hardhat_rpc_url).rstrip("/")

    @property
    def should_run_heartbeat_monitor(self) -> bool:
        if self.heartbeat_monitor_enabled is not None:
            return self.heartbeat_monitor_enabled
        if self.app_env == "test":
            return False
        # Disable infinite background loop on Vercel serverless functions unless explicitly opted in.
        if os.getenv("VERCEL"):
            return False
        return True


@lru_cache
def get_settings() -> Settings:
    return Settings()
