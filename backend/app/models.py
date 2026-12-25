from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="operator")
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    jobs: Mapped[list["Job"]] = relationship(back_populates="owner")


class Worker(Base):
    __tablename__ = "workers"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    hostname: Mapped[str] = mapped_column(String(128), nullable=False, default="localhost")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="online", index=True)
    # online | degraded | offline | recovering | draining
    concurrency: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    active_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cpu_percent: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    memory_mb: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    simulated_disconnect: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    fault_injection_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    supported_tasks: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    capabilities: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    control_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_heartbeat_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )
    registered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    disconnected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    failure_events: Mapped[list["FailureEvent"]] = relationship(back_populates="worker")


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    owner_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    task_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued", index=True)
    # queued | running | verifying | completed | failed | cancelled
    total_tasks: Mapped[int] = mapped_column(Integer, nullable=False)
    chunk_size: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    queued_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    running_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retried_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    verification_sample_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.10)
    verified_tasks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mismatch_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    queue_backend: Mapped[str] = mapped_column(String(32), nullable=False, default="redis")
    image_width: Mapped[int] = mapped_column(Integer, nullable=False, default=256)
    image_height: Mapped[int] = mapped_column(Integer, nullable=False, default=256)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    seed: Mapped[str] = mapped_column(String(64), nullable=False, default="computemesh-seed")
    final_output_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    simulated_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    demo_state: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    owner: Mapped[User | None] = relationship(back_populates="jobs")
    tasks: Mapped[list["Task"]] = relationship(back_populates="job", cascade="all, delete-orphan")
    blockchain_txs: Mapped[list["BlockchainTransaction"]] = relationship(back_populates="job")


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (
        UniqueConstraint("job_id", "task_index", name="uq_task_job_index"),
        Index("ix_tasks_job_status", "job_id", "status"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    job_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_index: Mapped[int] = mapped_column(Integer, nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued", index=True)
    # queued | running | retrying | completed | failed | cancelled
    assigned_worker_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    rq_job_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    attempt_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_retries: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    current_attempt_token: Mapped[str | None] = mapped_column(String(64), nullable=True)
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    requires_verification: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    verification_status: Mapped[str] = mapped_column(String(32), nullable=False, default="none")
    # none | pending | verified | mismatch | reverified
    canonical_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    execution_duration_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    job: Mapped[Job] = relationship(back_populates="tasks")
    assigned_worker: Mapped[Worker | None] = relationship()
    results: Mapped[list["Result"]] = relationship(back_populates="task", cascade="all, delete-orphan")
    verifications: Mapped[list["VerificationRecord"]] = relationship(back_populates="task")


class Result(Base):
    __tablename__ = "results"
    __table_args__ = (
        Index("ix_results_task_role", "task_id", "submission_role"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    task_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    job_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    worker_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    worker_name: Mapped[str] = mapped_column(String(64), nullable=False)
    submission_role: Mapped[str] = mapped_column(String(32), nullable=False, default="primary")
    # primary | verification | re_verification
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="accepted")
    # accepted | duplicate_rejected | stale_rejected | tampered
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    attempt_token: Mapped[str | None] = mapped_column(String(64), nullable=True)
    output_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    execution_duration_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    output_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    preview_png_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    output_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    was_tampered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    task: Mapped[Task] = relationship(back_populates="results")


class FailureEvent(Base):
    __tablename__ = "failure_events"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    worker_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    worker_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    job_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True
    )
    task_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True
    )
    event_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    # heartbeat_missed | worker_offline | worker_recovered | task_requeued
    # task_failed_max_retries | disconnect_simulated | duplicate_rejected
    # stale_attempt_rejected | verification_mismatch
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="warning")
    # info | warning | error | critical
    message: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    worker: Mapped[Worker | None] = relationship(back_populates="failure_events")


class VerificationRecord(Base):
    __tablename__ = "verification_records"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    job_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    primary_worker_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True
    )
    primary_worker_name: Mapped[str] = mapped_column(String(64), nullable=False)
    primary_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    verifier_worker_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True
    )
    verifier_worker_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verifier_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reverifier_worker_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reverifier_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending", index=True)
    # pending | matched | mismatch | reverified_match | reverified_failed
    hash_match: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    tamper_injected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    task: Mapped[Task] = relationship(back_populates="verifications")


class BlockchainTransaction(Base):
    __tablename__ = "blockchain_transactions"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    job_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    tx_hash: Mapped[str] = mapped_column(String(80), nullable=False, unique=True, index=True)
    contract_address: Mapped[str] = mapped_column(String(64), nullable=False)
    network_name: Mapped[str] = mapped_column(String(48), nullable=False, default="hardhat-local")
    chain_id: Mapped[int] = mapped_column(Integer, nullable=False, default=31337)
    block_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gas_used: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    task_count: Mapped[int] = mapped_column(Integer, nullable=False)
    verified_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    simulated_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="confirmed", index=True)
    # pending | confirmed | rejected_duplicate | failed | unavailable
    on_chain_timestamp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recorded_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    event_data: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    job: Mapped[Job] = relationship(back_populates="blockchain_txs")


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    job_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True
    )
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    total_tasks: Mapped[int] = mapped_column(Integer, nullable=False)
    worker_count: Mapped[int] = mapped_column(Integer, nullable=False)
    total_duration_ms: Mapped[float] = mapped_column(Float, nullable=False)
    avg_task_ms: Mapped[float] = mapped_column(Float, nullable=False)
    p50_task_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    p95_task_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    throughput_tasks_per_sec: Mapped[float] = mapped_column(Float, nullable=False)
    retries_recovered: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failure_injected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
