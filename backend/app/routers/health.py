from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.adapters.lambda_adapter import AWSLambdaAdapter
from app.config import get_settings
from app.database import get_db
from app.queue.factory import get_queue_adapter
from app.security import APPROVED_TASK_TYPES
from app.services.blockchain_service import blockchain_service

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict:
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    queue_stats = get_queue_adapter().get_stats()
    chain_status = blockchain_service.get_status()
    lambda_status = AWSLambdaAdapter().status()
    settings = get_settings()

    return {
        "status": "ok" if db_ok else "degraded",
        "environment": settings.app_env,
        "database": {"connected": db_ok},
        "queue": queue_stats,
        "blockchain": chain_status,
        "aws_lambda": lambda_status,
        "approved_task_types": list(APPROVED_TASK_TYPES.keys()),
    }


@router.get("/task-types")
def list_task_types() -> dict:
    return {"task_types": APPROVED_TASK_TYPES}
