from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class JobCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=1000)
    task_type: str = Field(default="edge_detect")
    total_tasks: int = Field(default=20, ge=1, le=500)
    chunk_size: int = Field(default=10, ge=1, le=100)
    image_width: int = Field(default=256, ge=64, le=1024)
    image_height: int = Field(default=256, ge=64, le=1024)
    verification_sample_rate: float = Field(default=0.10, ge=0.0, le=1.0)
    seed: str | None = Field(default=None, max_length=64)
    parameters: dict[str, Any] = Field(default_factory=dict)


class WorkerRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=64)
    hostname: str = Field(default="localhost", max_length=128)
    concurrency: int = Field(default=2, ge=1, le=16)
    supported_tasks: list[str] = Field(default_factory=list)
    capabilities: dict[str, Any] = Field(default_factory=dict)
    control_url: str | None = Field(default=None, max_length=255)


class WorkerHeartbeatRequest(BaseModel):
    active_tasks: int = Field(default=0, ge=0, le=64)
    cpu_percent: float = Field(default=0.0, ge=0.0, le=100.0)
    memory_mb: float = Field(default=0.0, ge=0.0)
    status: str = Field(default="online")


class TaskClaimRequest(BaseModel):
    worker_id: str
    worker_name: str
    task_id: str
    attempt_token: str | None = None
    is_verification: bool = False
    verification_record_id: str | None = None
    is_reverification: bool = False


class TaskResultRequest(BaseModel):
    worker_id: str
    worker_name: str
    attempt_token: str | None = None
    output_hash: str = Field(..., min_length=64, max_length=64)
    execution_duration_ms: float = Field(..., ge=0.0)
    output_size_bytes: int = Field(default=0, ge=0)
    preview_png_b64: str | None = Field(default=None, max_length=200_000)
    output_metadata: dict[str, Any] = Field(default_factory=dict)
    submission_role: str = Field(default="primary")  # primary | verification | re_verification
    verification_record_id: str | None = None
    was_tampered: bool = False


class TaskFailRequest(BaseModel):
    worker_id: str
    worker_name: str
    attempt_token: str | None = None
    error_message: str = Field(default="Worker reported task error", max_length=1000)


class SimulateDisconnectRequest(BaseModel):
    duration_seconds: float | None = Field(default=15.0, ge=2.0, le=300.0)
    reason: str = Field(default="Controlled failure simulation from Failure Lab", max_length=250)


class DemoRunRequest(BaseModel):
    total_tasks: int = Field(default=100, ge=10, le=200)
    task_type: str = Field(default="edge_detect")
    disconnect_after_tasks: int = Field(default=28, ge=5, le=150)
    disconnect_duration_seconds: float = Field(default=22.0, ge=8.0, le=120.0)
    verification_sample_rate: float = Field(default=0.10, ge=0.05, le=0.50)


class VerificationTriggerRequest(BaseModel):
    inject_tamper: bool = Field(default=False)


class BenchmarkRunRequest(BaseModel):
    label: str = Field(default="Cluster Throughput Benchmark", max_length=120)
    total_tasks: int = Field(default=50, ge=10, le=200)
    task_type: str = Field(default="grayscale")
    image_width: int = Field(default=256, ge=64, le=1024)
    image_height: int = Field(default=256, ge=64, le=1024)


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    description: str
    task_type: str
    status: str
    total_tasks: int
    chunk_size: int
    queued_tasks: int
    running_tasks: int
    completed_tasks: int
    failed_tasks: int
    retried_tasks: int
    verification_sample_rate: float
    verified_tasks: int
    mismatch_count: int
    queue_backend: str
    image_width: int
    image_height: int
    parameters: dict[str, Any]
    seed: str
    final_output_hash: str | None
    simulated_credits: int
    is_demo: bool
    demo_state: dict[str, Any] | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    updated_at: datetime


class WorkerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    hostname: str
    status: str
    concurrency: int
    active_tasks: int
    completed_tasks: int
    failed_tasks: int
    cpu_percent: float
    memory_mb: float
    simulated_disconnect: bool
    fault_injection_mode: str | None
    supported_tasks: list[str]
    capabilities: dict[str, Any]
    last_heartbeat_at: datetime
    registered_at: datetime
    disconnected_at: datetime | None
    updated_at: datetime


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_id: str
    task_index: int
    chunk_index: int
    task_type: str
    status: str
    assigned_worker_id: str | None
    rq_job_id: str | None
    attempt_count: int
    max_retries: int
    requires_verification: bool
    verification_status: str
    canonical_hash: str | None
    execution_duration_ms: float | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    updated_at: datetime


class ResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    task_id: str
    job_id: str
    worker_id: str | None
    worker_name: str
    submission_role: str
    status: str
    attempt_number: int
    output_hash: str
    execution_duration_ms: float
    output_size_bytes: int
    preview_png_b64: str | None
    output_metadata: dict[str, Any]
    was_tampered: bool
    submitted_at: datetime


class FailureEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    worker_id: str | None
    worker_name: str | None
    job_id: str | None
    task_id: str | None
    event_type: str
    severity: str
    message: str
    details: dict[str, Any]
    created_at: datetime


class VerificationRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_id: str
    task_id: str
    primary_worker_id: str | None
    primary_worker_name: str
    primary_hash: str
    verifier_worker_id: str | None
    verifier_worker_name: str | None
    verifier_hash: str | None
    reverifier_worker_name: str | None
    reverifier_hash: str | None
    status: str
    hash_match: bool | None
    tamper_injected: bool
    notes: str | None
    created_at: datetime
    verified_at: datetime | None


class BlockchainTxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_id: str
    tx_hash: str
    contract_address: str
    network_name: str
    chain_id: int
    block_number: int | None
    gas_used: int | None
    output_hash: str
    task_count: int
    verified_count: int
    simulated_credits: int
    status: str
    on_chain_timestamp: int | None
    recorded_by: str | None
    event_data: dict[str, Any]
    created_at: datetime


class BenchmarkRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    label: str
    job_id: str | None
    task_type: str
    total_tasks: int
    worker_count: int
    total_duration_ms: float
    avg_task_ms: float
    p50_task_ms: float
    p95_task_ms: float
    throughput_tasks_per_sec: float
    retries_recovered: int
    failure_injected: bool
    metrics: dict[str, Any]
    created_at: datetime
