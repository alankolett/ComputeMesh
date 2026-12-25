from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BlockchainTransaction, Job
from app.schemas import BlockchainTxOut
from app.services.blockchain_service import blockchain_service

router = APIRouter(prefix="/api/blockchain", tags=["blockchain"])


@router.get("/status")
def get_blockchain_status() -> dict:
    return blockchain_service.get_status()


@router.get("/transactions", response_model=list[BlockchainTxOut])
def list_transactions(db: Session = Depends(get_db)) -> list[BlockchainTransaction]:
    return list(
        db.scalars(select(BlockchainTransaction).order_by(desc(BlockchainTransaction.created_at)).limit(100)).all()
    )


@router.get("/jobs/{job_id}")
def inspect_job_on_chain(job_id: str, db: Session = Depends(get_db)) -> dict:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    tx = db.scalar(select(BlockchainTransaction).where(BlockchainTransaction.job_id == job_id))
    on_chain = blockchain_service.inspect_on_chain_record(job_id)
    return {
        "off_chain": {
            "job_id": job.id,
            "title": job.title,
            "status": job.status,
            "final_output_hash": job.final_output_hash,
            "completed_tasks": job.completed_tasks,
            "verified_tasks": job.verified_tasks,
            "simulated_credits": job.simulated_credits,
            "db_tx": BlockchainTxOut.model_validate(tx).model_dump(mode="json") if tx else None,
        },
        "on_chain": on_chain,
    }


@router.post("/jobs/{job_id}/record")
def force_record_job(job_id: str, db: Session = Depends(get_db)) -> dict:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != "completed" or not job.final_output_hash:
        raise HTTPException(status_code=400, detail="Only completed jobs with output hash can be recorded")
    tx = blockchain_service.record_job_completion(db, job)
    if not tx:
        raise HTTPException(status_code=503, detail="Blockchain node unavailable or transaction failed")
    return BlockchainTxOut.model_validate(tx).model_dump(mode="json")
