from __future__ import annotations

import asyncio
import logging
from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class EventBroadcaster:
    """In-memory pub/sub hub fanning out live events to WebSocket and SSE clients."""

    def __init__(self, history_size: int = 120) -> None:
        self._ws_clients: set[WebSocket] = set()
        self._sse_queues: set[asyncio.Queue[dict[str, Any]]] = set()
        self._history: deque[dict[str, Any]] = deque(maxlen=history_size)
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect_ws(self, ws: WebSocket) -> None:
        await ws.accept()
        self._ws_clients.add(ws)
        # Send recent snapshot events so newly opened tabs are immediately populated.
        try:
            await ws.send_json({"type": "history", "events": list(self._history)[-30:]})
        except Exception:
            self._ws_clients.discard(ws)

    def disconnect_ws(self, ws: WebSocket) -> None:
        self._ws_clients.discard(ws)

    def subscribe_sse(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=100)
        self._sse_queues.add(q)
        return q

    def unsubscribe_sse(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._sse_queues.discard(q)

    def recent_events(self, limit: int = 50) -> list[dict[str, Any]]:
        return list(self._history)[-limit:]

    async def _fanout(self, message: dict[str, Any]) -> None:
        stale_ws: list[WebSocket] = []
        for ws in list(self._ws_clients):
            try:
                await ws.send_json(message)
            except Exception:
                stale_ws.append(ws)
        for ws in stale_ws:
            self._ws_clients.discard(ws)

        stale_q: list[asyncio.Queue[dict[str, Any]]] = []
        for q in list(self._sse_queues):
            try:
                if q.full():
                    q.get_nowait()
                q.put_nowait(message)
            except Exception:
                stale_q.append(q)
        for q in stale_q:
            self._sse_queues.discard(q)

    def publish(self, event_type: str, data: dict[str, Any]) -> None:
        message = {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": data,
        }
        self._history.append(message)
        if self._loop and self._loop.is_running():
            try:
                running_loop = asyncio.get_running_loop()
            except RuntimeError:
                running_loop = None
            if running_loop is self._loop:
                self._loop.create_task(self._fanout(message))
            else:
                asyncio.run_coroutine_threadsafe(self._fanout(message), self._loop)


broadcaster = EventBroadcaster()
