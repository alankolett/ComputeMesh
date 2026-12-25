"""Initial ComputeMesh schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-25
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("email", sa.String(length=255), nullable=False, unique=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="operator"),
        sa.Column("password_hash", sa.String(length=256), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "workers",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("name", sa.String(length=64), nullable=False, unique=True),
        sa.Column("hostname", sa.String(length=128), nullable=False, server_default="localhost"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="online"),
        sa.Column("concurrency", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("active_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completed_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("cpu_percent", sa.Float(), nullable=False, server_default="0"),
        sa.Column("memory_mb", sa.Float(), nullable=False, server_default="0"),
        sa.Column("simulated_disconnect", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("fault_injection_mode", sa.String(length=32), nullable=True),
        sa.Column("supported_tasks", sa.JSON(), nullable=False),
        sa.Column("capabilities", sa.JSON(), nullable=False),
        sa.Column("control_url", sa.String(length=255), nullable=True),
        sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("disconnected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_workers_name", "workers", ["name"], unique=True)
    op.create_index("ix_workers_status", "workers", ["status"])
    op.create_index("ix_workers_last_heartbeat_at", "workers", ["last_heartbeat_at"])

    op.create_table(
        "jobs",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("owner_id", sa.Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("task_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="queued"),
        sa.Column("total_tasks", sa.Integer(), nullable=False),
        sa.Column("chunk_size", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("queued_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("running_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completed_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("retried_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("verification_sample_rate", sa.Float(), nullable=False, server_default="0.1"),
        sa.Column("verified_tasks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("mismatch_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("queue_backend", sa.String(length=32), nullable=False, server_default="redis"),
        sa.Column("image_width", sa.Integer(), nullable=False, server_default="256"),
        sa.Column("image_height", sa.Integer(), nullable=False, server_default="256"),
        sa.Column("parameters", sa.JSON(), nullable=False),
        sa.Column("seed", sa.String(length=64), nullable=False, server_default="computemesh-seed"),
        sa.Column("final_output_hash", sa.String(length=64), nullable=True),
        sa.Column("simulated_credits", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("demo_state", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_jobs_owner_id", "jobs", ["owner_id"])
    op.create_index("ix_jobs_task_type", "jobs", ["task_type"])
    op.create_index("ix_jobs_status", "jobs", ["status"])
    op.create_index("ix_jobs_created_at", "jobs", ["created_at"])

    op.create_table(
        "tasks",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("task_index", sa.Integer(), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("task_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="queued"),
        sa.Column(
            "assigned_worker_id", sa.Uuid(as_uuid=False), sa.ForeignKey("workers.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("rq_job_id", sa.String(length=128), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_retries", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("current_attempt_token", sa.String(length=64), nullable=True),
        sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("requires_verification", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("verification_status", sa.String(length=32), nullable=False, server_default="none"),
        sa.Column("canonical_hash", sa.String(length=64), nullable=True),
        sa.Column("execution_duration_ms", sa.Float(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("job_id", "task_index", name="uq_task_job_index"),
    )
    op.create_index("ix_tasks_job_id", "tasks", ["job_id"])
    op.create_index("ix_tasks_status", "tasks", ["status"])
    op.create_index("ix_tasks_assigned_worker_id", "tasks", ["assigned_worker_id"])
    op.create_index("ix_tasks_job_status", "tasks", ["job_id", "status"])

    op.create_table(
        "results",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("task_id", sa.Uuid(as_uuid=False), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("worker_id", sa.Uuid(as_uuid=False), sa.ForeignKey("workers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("worker_name", sa.String(length=64), nullable=False),
        sa.Column("submission_role", sa.String(length=32), nullable=False, server_default="primary"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="accepted"),
        sa.Column("attempt_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("attempt_token", sa.String(length=64), nullable=True),
        sa.Column("output_hash", sa.String(length=64), nullable=False),
        sa.Column("execution_duration_ms", sa.Float(), nullable=False, server_default="0"),
        sa.Column("output_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("preview_png_b64", sa.Text(), nullable=True),
        sa.Column("output_metadata", sa.JSON(), nullable=False),
        sa.Column("was_tampered", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_results_task_id", "results", ["task_id"])
    op.create_index("ix_results_job_id", "results", ["job_id"])
    op.create_index("ix_results_worker_id", "results", ["worker_id"])
    op.create_index("ix_results_output_hash", "results", ["output_hash"])
    op.create_index("ix_results_task_role", "results", ["task_id", "submission_role"])

    op.create_table(
        "failure_events",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("worker_id", sa.Uuid(as_uuid=False), sa.ForeignKey("workers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("worker_name", sa.String(length=64), nullable=True),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("task_id", sa.Uuid(as_uuid=False), sa.ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.String(length=48), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="warning"),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_failure_events_worker_id", "failure_events", ["worker_id"])
    op.create_index("ix_failure_events_job_id", "failure_events", ["job_id"])
    op.create_index("ix_failure_events_task_id", "failure_events", ["task_id"])
    op.create_index("ix_failure_events_event_type", "failure_events", ["event_type"])
    op.create_index("ix_failure_events_created_at", "failure_events", ["created_at"])

    op.create_table(
        "verification_records",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("task_id", sa.Uuid(as_uuid=False), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "primary_worker_id", sa.Uuid(as_uuid=False), sa.ForeignKey("workers.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("primary_worker_name", sa.String(length=64), nullable=False),
        sa.Column("primary_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "verifier_worker_id", sa.Uuid(as_uuid=False), sa.ForeignKey("workers.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("verifier_worker_name", sa.String(length=64), nullable=True),
        sa.Column("verifier_hash", sa.String(length=64), nullable=True),
        sa.Column("reverifier_worker_name", sa.String(length=64), nullable=True),
        sa.Column("reverifier_hash", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("hash_match", sa.Boolean(), nullable=True),
        sa.Column("tamper_injected", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_verification_records_job_id", "verification_records", ["job_id"])
    op.create_index("ix_verification_records_task_id", "verification_records", ["task_id"])
    op.create_index("ix_verification_records_status", "verification_records", ["status"])
    op.create_index("ix_verification_records_created_at", "verification_records", ["created_at"])

    op.create_table(
        "blockchain_transactions",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("tx_hash", sa.String(length=80), nullable=False, unique=True),
        sa.Column("contract_address", sa.String(length=64), nullable=False),
        sa.Column("network_name", sa.String(length=48), nullable=False, server_default="hardhat-local"),
        sa.Column("chain_id", sa.Integer(), nullable=False, server_default="31337"),
        sa.Column("block_number", sa.Integer(), nullable=True),
        sa.Column("gas_used", sa.Integer(), nullable=True),
        sa.Column("output_hash", sa.String(length=64), nullable=False),
        sa.Column("task_count", sa.Integer(), nullable=False),
        sa.Column("verified_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("simulated_credits", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="confirmed"),
        sa.Column("on_chain_timestamp", sa.Integer(), nullable=True),
        sa.Column("recorded_by", sa.String(length=64), nullable=True),
        sa.Column("event_data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_blockchain_transactions_job_id", "blockchain_transactions", ["job_id"], unique=True)
    op.create_index("ix_blockchain_transactions_tx_hash", "blockchain_transactions", ["tx_hash"], unique=True)
    op.create_index("ix_blockchain_transactions_status", "blockchain_transactions", ["status"])
    op.create_index("ix_blockchain_transactions_created_at", "blockchain_transactions", ["created_at"])

    op.create_table(
        "benchmark_runs",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("job_id", sa.Uuid(as_uuid=False), sa.ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("task_type", sa.String(length=64), nullable=False),
        sa.Column("total_tasks", sa.Integer(), nullable=False),
        sa.Column("worker_count", sa.Integer(), nullable=False),
        sa.Column("total_duration_ms", sa.Float(), nullable=False),
        sa.Column("avg_task_ms", sa.Float(), nullable=False),
        sa.Column("p50_task_ms", sa.Float(), nullable=False, server_default="0"),
        sa.Column("p95_task_ms", sa.Float(), nullable=False, server_default="0"),
        sa.Column("throughput_tasks_per_sec", sa.Float(), nullable=False),
        sa.Column("retries_recovered", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failure_injected", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("metrics", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_benchmark_runs_created_at", "benchmark_runs", ["created_at"])


def downgrade() -> None:
    op.drop_table("benchmark_runs")
    op.drop_table("blockchain_transactions")
    op.drop_table("verification_records")
    op.drop_table("failure_events")
    op.drop_table("results")
    op.drop_table("tasks")
    op.drop_table("jobs")
    op.drop_table("workers")
    op.drop_table("users")
