from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.queue.factory import get_queue_adapter
from app.routers import (
    auth,
    benchmarks,
    blockchain,
    dashboard,
    demo,
    failures,
    health,
    jobs,
    stream,
    tasks,
    verification,
    workers,
)
from app.services.auth_service import ensure_seed_user
from app.services.events import broadcaster
from app.services.worker_service import detect_and_recover_stale_workers

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("computemesh.backend")


async def _heartbeat_monitor_loop(stop_event: asyncio.Event) -> None:
    settings = get_settings()
    queue = get_queue_adapter()
    logger.info(
        "Heartbeat failure-detection monitor started (interval=%.1fs, timeout=%.1fs)",
        settings.monitor_poll_interval_seconds,
        settings.heartbeat_timeout_seconds,
    )
    while not stop_event.is_set():
        try:
            with SessionLocal() as db:
                result = detect_and_recover_stale_workers(db, queue)
                if result["marked_offline"] or result["requeued_tasks"]:
                    logger.warning("Recovery monitor action: %s", result)
        except Exception as exc:
            logger.exception("Heartbeat monitor error: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=settings.monitor_poll_interval_seconds)
        except asyncio.TimeoutError:
            continue


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    broadcaster.bind_loop(asyncio.get_running_loop())

    # Ensure tables exist (useful for SQLite/test runs and Vercel ephemeral /tmp SQLite)
    if settings.resolved_database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        ensure_seed_user(db)
        if settings.resolved_queue_backend == "vercel":
            from sqlalchemy import select
            from app.models import Worker
            from app.schemas import WorkerRegisterRequest
            from app.services.worker_service import register_worker

            if not db.scalars(select(Worker)).first():
                for idx in range(1, 6):
                    register_worker(
                        db,
                        WorkerRegisterRequest(
                            name=f"worker-{idx}",
                            hostname=f"vercel-worker-{idx}",
                            concurrency=2,
                            capabilities={
                                "mode": "vercel-http-worker",
                                "canonical_hash": "CM1-sha256",
                            },
                        ),
                    )

    stop_event = asyncio.Event()
    monitor_task = None
    if settings.should_run_heartbeat_monitor:
        monitor_task = asyncio.create_task(_heartbeat_monitor_loop(stop_event))

    logger.info("ComputeMesh API ready (queue=%s)", settings.queue_backend)
    try:
        yield
    finally:
        stop_event.set()
        if monitor_task:
            monitor_task.cancel()
            try:
                await monitor_task
            except asyncio.CancelledError:
                pass


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ComputeMesh API",
        version="1.0.0",
        description="Distributed computing network control plane with fault recovery, verification, and blockchain ledger.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(dashboard.router)
    app.include_router(jobs.router)
    app.include_router(tasks.router)
    app.include_router(workers.router)
    app.include_router(failures.router)
    app.include_router(verification.router)
    app.include_router(blockchain.router)
    app.include_router(demo.router)
    app.include_router(benchmarks.router)
    app.include_router(stream.router)

    @app.get("/")
    def root() -> dict:
        return {"service": "ComputeMesh API", "version": "1.0.0", "docs": "/docs"}

    return app


app = create_app()
