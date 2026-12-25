from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.queue.factory import get_queue_adapter
from app.schemas import BenchmarkRunOut, BenchmarkRunRequest, JobCreateRequest, JobOut
from app.services.benchmark_service import list_benchmarks
from app.services.job_service import create_job

router = APIRouter(prefix="/api/benchmarks", tags=["benchmarks"])


@router.get("", response_model=list[BenchmarkRunOut])
def get_benchmarks(db: Session = Depends(get_db)) -> list:
    return list_benchmarks(db=db)


@router.post("/run", response_model=JobOut)
def trigger_benchmark_job(payload: BenchmarkRunRequest, db: Session = Depends(get_db)) -> dict:
    job = create_job(
        db=db,
        queue=get_queue_adapter(),
        req=JobCreateRequest(
            title=f"Benchmark: {payload.label}",
            description=f"Automated cluster benchmark ({payload.total_tasks} {payload.task_type} tasks).",
            task_type=payload.task_type,
            total_tasks=payload.total_tasks,
            chunk_size=10,
            image_width=payload.image_width,
            image_height=payload.image_height,
            verification_sample_rate=0.05,
        ),
    )
    return job
