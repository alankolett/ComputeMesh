from __future__ import annotations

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

    heartbeat_interval_seconds: float = 2.0
    heartbeat_timeout_seconds: float = 6.0
    monitor_poll_interval_seconds: float = 1.5
    max_task_retries: int = 3
    retry_backoff_base_seconds: float = 1.5
    task_timeout_seconds: int = 30
    verification_sample_rate: float = 0.10
    simulated_credit_rate_per_task: int = 10

    blockchain_enabled: bool = True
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
