from __future__ import annotations

import math
from datetime import timezone

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models import BenchmarkRun, Job, Task, Worker


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * pct
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(sorted_vals[int(k)], 2)
    return round(sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f), 2)


def record_benchmark_from_job(db: Session, job: Job, label: str | None = None) -> BenchmarkRun | None:
    if job.status != "completed" or not job.started_at or not job.completed_at:
        return None
    existing = db.scalar(select(BenchmarkRun).where(BenchmarkRun.job_id == job.id))
    if existing:
        return existing

    tasks = db.scalars(
        select(Task).where(Task.job_id == job.id, Task.status == "completed")
    ).all()
    if not tasks:
        return None

    durations = sorted(t.execution_duration_ms for t in tasks if t.execution_duration_ms is not None)
    s = job.started_at if job.started_at.tzinfo else job.started_at.replace(tzinfo=timezone.utc)
    c = job.completed_at if job.completed_at.tzinfo else job.completed_at.replace(tzinfo=timezone.utc)
    wall_ms = max(1.0, (c - s).total_seconds() * 1000.0)
    throughput = round(len(tasks) / (wall_ms / 1000.0), 2)

    worker_counts: dict[str, int] = {}
    for t in tasks:
        if t.assigned_worker_id:
            w = db.get(Worker, t.assigned_worker_id)
            if w:
                worker_counts[w.name] = worker_counts.get(w.name, 0) + 1

    run = BenchmarkRun(
        label=label or f"{job.title} ({len(tasks)} tasks)",
        job_id=job.id,
        task_type=job.task_type,
        total_tasks=len(tasks),
        worker_count=max(1, len(worker_counts)),
        total_duration_ms=round(wall_ms, 2),
        avg_task_ms=round(sum(durations) / len(durations), 2) if durations else 0.0,
        p50_task_ms=_percentile(durations, 0.50),
        p95_task_ms=_percentile(durations, 0.95),
        throughput_tasks_per_sec=throughput,
        retries_recovered=job.retried_tasks,
        failure_injected=bool(job.is_demo or job.retried_tasks > 0),
        metrics={"worker_distribution": worker_counts, "verified_tasks": job.verified_tasks},
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def list_benchmarks(db: Session, limit: int = 30) -> list[BenchmarkRun]:
    # Auto-sync any newly completed jobs into benchmark_runs so charts reflect real executions
    completed_jobs = db.scalars(
        select(Job).where(Job.status == "completed").order_by(desc(Job.completed_at)).limit(20)
    ).all()
    for job in completed_jobs:
        record_benchmark_from_job(db, job)
    return list(db.scalars(select(BenchmarkRun).order_by(desc(BenchmarkRun.created_at)).limit(limit)).all())
