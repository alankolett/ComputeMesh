import type { LiveEvent } from "../types";

export function connectEventStream(
  onEvent: (event: LiveEvent) => void,
  onHistory: (events: LiveEvent[]) => void,
  onStatusChange: (connected: boolean) => void
): () => void {
  const configured = import.meta.env.VITE_WS_URL;
  // Vercel serverless functions do not maintain persistent WebSockets; fall back cleanly to polling.
  if (!configured && (import.meta.env.VITE_POLL_ONLY === "true" || window.location.hostname.endsWith(".vercel.app"))) {
    onStatusChange(false);
    return () => {};
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = configured || `${protocol}//${window.location.host}/ws`;

  let ws: WebSocket | null = null;
  let closed = false;
  let retryTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => onStatusChange(true);
      ws.onclose = () => {
        onStatusChange(false);
        if (!closed) {
          retryTimer = window.setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => {
        onStatusChange(false);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "history" && Array.isArray(msg.events)) {
            onHistory(msg.events as LiveEvent[]);
          } else if (msg.type) {
            onEvent(msg as LiveEvent);
          }
        } catch {
          // ignore malformed messages
        }
      };
    } catch {
      onStatusChange(false);
      if (!closed) {
        retryTimer = window.setTimeout(connect, 3000);
      }
    }
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    if (ws) ws.close();
  };
}
