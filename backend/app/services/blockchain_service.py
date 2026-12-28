from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session
from web3 import Web3

from app.config import get_settings
from app.models import BlockchainTransaction, FailureEvent, Job
from app.services.events import broadcaster

logger = logging.getLogger(__name__)


class BlockchainService:
    """Backend service interacting with ComputeMeshRegistry on Hardhat (local or bound service)."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._w3: Web3 | None = None
        self._contract = None
        self._deployment: dict[str, Any] | None = None

    def _fetch_deployment(self, rpc_url: str) -> dict[str, Any] | None:
        deployment_path = Path(self.settings.deployment_info_path)
        if deployment_path.exists():
            return json.loads(deployment_path.read_text(encoding="utf-8"))
        # Fallback for Vercel Services (no shared volume): fetch over the bound CONTRACTS_URL.
        try:
            resp = httpx.get(f"{rpc_url}/deployment.json", timeout=2.5)
            if resp.status_code == 200:
                return resp.json()
        except Exception as exc:
            logger.debug("Could not fetch deployment.json from %s: %s", rpc_url, exc)
        return self._deployment

    def _load_connection(self) -> tuple[Web3 | None, Any | None, dict[str, Any] | None]:
        settings = get_settings()
        if not settings.blockchain_enabled:
            return None, None, None

        rpc_url = settings.resolved_hardhat_rpc_url
        deployment = self._fetch_deployment(rpc_url)
        if not deployment:
            return None, None, None

        try:
            w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 2.5}))
            if not w3.is_connected():
                return None, None, deployment
            address = Web3.to_checksum_address(deployment["address"])
            # Validate bytecode exists (handles Hardhat restarts)
            code = w3.eth.get_code(address)
            if not code or code == b"":
                return w3, None, deployment
            contract = w3.eth.contract(address=address, abi=deployment["abi"])
            self._w3 = w3
            self._contract = contract
            self._deployment = deployment
            return w3, contract, deployment
        except Exception as exc:
            logger.warning("Blockchain connection unavailable (%s): %s", rpc_url, exc)
            return None, None, None

    def get_status(self) -> dict[str, Any]:
        w3, contract, deployment = self._load_connection()
        if not self.settings.blockchain_enabled:
            return {"enabled": False, "connected": False, "network": "disabled"}
        if not deployment:
            return {
                "enabled": True,
                "connected": False,
                "network": "hardhat-local",
                "reason": "Contract deployment artifact not found yet",
            }
        if not w3 or not contract:
            return {
                "enabled": True,
                "connected": False,
                "network": "hardhat-local",
                "contract_address": deployment.get("address"),
                "reason": "Hardhat RPC node unreachable or contract not yet deployed",
            }
        try:
            block_num = w3.eth.block_number
            total_jobs = contract.functions.totalJobsRecorded().call()
            total_credits = contract.functions.totalSimulatedCredits().call()
            return {
                "enabled": True,
                "connected": True,
                "network": "hardhat-local",
                "chain_id": int(deployment.get("chainId", self.settings.chain_id)),
                "contract_address": deployment["address"],
                "contract_name": deployment.get("contractName", "ComputeMeshRegistry"),
                "block_number": block_num,
                "on_chain_jobs_recorded": int(total_jobs),
                "on_chain_simulated_credits": int(total_credits),
                "deployed_at": deployment.get("deployedAt"),
                "credits_note": "Simulated integer accounting units only (not a cryptocurrency).",
            }
        except Exception as exc:
            return {
                "enabled": True,
                "connected": False,
                "network": "hardhat-local",
                "contract_address": deployment.get("address"),
                "reason": str(exc),
            }

    def record_job_completion(self, db: Session, job: Job) -> BlockchainTransaction | None:
        """Record a completed job on-chain, enforcing idempotency off-chain and on-chain."""
        if not get_settings().blockchain_enabled:
            return None
        existing = db.scalar(select(BlockchainTransaction).where(BlockchainTransaction.job_id == job.id))
        if existing and existing.status == "confirmed":
            logger.info("Job %s already recorded on-chain (tx=%s); skipping duplicate.", job.id, existing.tx_hash)
            db.add(
                FailureEvent(
                    job_id=job.id,
                    event_type="duplicate_rejected",
                    severity="warning",
                    message=f"Duplicate blockchain completion rejected for job {job.id[:8]} (already recorded).",
                    details={"existing_tx_hash": existing.tx_hash},
                )
            )
            db.commit()
            return existing

        if not job.final_output_hash:
            logger.warning("Cannot record job %s on-chain without final_output_hash", job.id)
            return None

        w3, contract, deployment = self._load_connection()
        if not w3 or not contract or not deployment:
            logger.warning("Hardhat unavailable when recording job %s", job.id)
            return None

        # Check on-chain duplicate protection directly before submitting tx
        if contract.functions.isJobRecorded(job.id).call():
            on_chain = contract.functions.getJobRecord(job.id).call()
            logger.warning("Job %s already exists on-chain; rejecting duplicate credit allocation.", job.id)
            db.add(
                FailureEvent(
                    job_id=job.id,
                    event_type="duplicate_rejected",
                    severity="warning",
                    message=f"On-chain contract already contains completion record for job {job.id[:8]}.",
                    details={"on_chain_credits": int(on_chain[4])},
                )
            )
            db.commit()
            return existing

        output_hash_hex = job.final_output_hash.removeprefix("0x")
        output_bytes32 = bytes.fromhex(output_hash_hex.ljust(64, "0")[:64])

        try:
            if self.settings.blockchain_private_key:
                account = w3.eth.account.from_key(self.settings.blockchain_private_key)
                nonce = w3.eth.get_transaction_count(account.address)
                tx = contract.functions.recordJobCompletion(
                    job.id,
                    output_bytes32,
                    int(job.completed_tasks),
                    int(job.verified_tasks),
                    int(job.simulated_credits),
                ).build_transaction(
                    {
                        "from": account.address,
                        "nonce": nonce,
                        "chainId": int(deployment.get("chainId", self.settings.chain_id)),
                        "gas": 400_000,
                        "gasPrice": w3.eth.gas_price,
                    }
                )
                signed = account.sign_transaction(tx)
                tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
                sender = account.address
            else:
                # Local Hardhat dev unlocked account #0 (development ONLY)
                sender = w3.eth.accounts[0]
                tx_hash = contract.functions.recordJobCompletion(
                    job.id,
                    output_bytes32,
                    int(job.completed_tasks),
                    int(job.verified_tasks),
                    int(job.simulated_credits),
                ).transact({"from": sender, "gas": 400_000})

            receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=15)
            tx_hex = tx_hash.hex() if tx_hash.hex().startswith("0x") else f"0x{tx_hash.hex()}"

            # Read back canonical record from chain for verification
            record = contract.functions.getJobRecord(job.id).call()
            on_chain_ts = int(record[5])

            event_data = {
                "event": "JobCompleted",
                "jobId": record[0],
                "outputHash": "0x" + record[1].hex(),
                "taskCount": int(record[2]),
                "verifiedCount": int(record[3]),
                "simulatedCredits": int(record[4]),
                "completedAt": on_chain_ts,
                "recordedBy": record[6],
            }

            if existing:
                tx_row = existing
                tx_row.tx_hash = tx_hex
                tx_row.block_number = int(receipt["blockNumber"])
                tx_row.gas_used = int(receipt["gasUsed"])
                tx_row.status = "confirmed"
                tx_row.on_chain_timestamp = on_chain_ts
                tx_row.recorded_by = sender
                tx_row.event_data = event_data
            else:
                tx_row = BlockchainTransaction(
                    job_id=job.id,
                    tx_hash=tx_hex,
                    contract_address=deployment["address"],
                    network_name="hardhat-local",
                    chain_id=int(deployment.get("chainId", self.settings.chain_id)),
                    block_number=int(receipt["blockNumber"]),
                    gas_used=int(receipt["gasUsed"]),
                    output_hash=job.final_output_hash,
                    task_count=int(job.completed_tasks),
                    verified_count=int(job.verified_tasks),
                    simulated_credits=int(job.simulated_credits),
                    status="confirmed",
                    on_chain_timestamp=on_chain_ts,
                    recorded_by=sender,
                    event_data=event_data,
                )
                db.add(tx_row)

            db.commit()
            db.refresh(tx_row)

            broadcaster.publish(
                "blockchain_recorded",
                {
                    "job_id": job.id,
                    "tx_hash": tx_hex,
                    "block_number": tx_row.block_number,
                    "simulated_credits": tx_row.simulated_credits,
                    "output_hash": tx_row.output_hash,
                    "contract_address": tx_row.contract_address,
                },
            )
            return tx_row
        except Exception as exc:
            logger.exception("Failed to record job %s on-chain: %s", job.id, exc)
            db.add(
                FailureEvent(
                    job_id=job.id,
                    event_type="blockchain_error",
                    severity="error",
                    message=f"On-chain record transaction failed for job {job.id[:8]}: {exc}",
                    details={"error": str(exc)},
                )
            )
            db.commit()
            return None

    def inspect_on_chain_record(self, job_id: str) -> dict[str, Any]:
        _, contract, deployment = self._load_connection()
        if not contract or not deployment:
            return {"found": False, "error": "Blockchain unavailable"}
        try:
            exists = contract.functions.isJobRecorded(job_id).call()
            if not exists:
                return {"found": False, "contract_address": deployment["address"]}
            rec = contract.functions.getJobRecord(job_id).call()
            return {
                "found": True,
                "contract_address": deployment["address"],
                "job_id": rec[0],
                "output_hash": "0x" + rec[1].hex(),
                "task_count": int(rec[2]),
                "verified_count": int(rec[3]),
                "simulated_credits": int(rec[4]),
                "completed_at": int(rec[5]),
                "recorded_by": rec[6],
            }
        except Exception as exc:
            return {"found": False, "error": str(exc)}


blockchain_service = BlockchainService()
