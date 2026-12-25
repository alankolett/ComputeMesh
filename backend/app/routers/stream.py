from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from app.services.events import broadcaster

router = APIRouter(tags=["stream"])


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await broadcaster.connect_ws(websocket)
    try:
        while True:
            # Keep connection alive; ignore client pings gracefully
            await websocket.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect_ws(websocket)
    except Exception:
        broadcaster.disconnect_ws(websocket)


@router.get("/api/stream")
async def sse_stream() -> StreamingResponse:
    queue = broadcaster.subscribe_sse()

    async def event_generator():
        try:
            for item in broadcaster.recent_events(10):
                yield f"data: {json.dumps(item)}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(msg)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            broadcaster.unsubscribe_sse(queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
