import React from "react";
import type { LiveEvent, Worker } from "../types";
import { timeAgo } from "../lib/format";

interface TopologyCanvasProps {
  workers: Worker[];
  events: LiveEvent[];
  queueDepth: number;
  blockchainConnected: boolean;
  height?: number;
  onWorkerClick?: (worker: Worker) => void;
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  workers,
  events,
  queueDepth,
  blockchainConnected,
  height = 330,
  onWorkerClick,
}) => {
  const wList = workers.length > 0 ? workers.slice(0, 6) : [];
  const viewW = 900;
  const viewH = height;
  const centerY = viewH / 2;

  const ctrlX = 88;
  const queueX = 262;
  const workerX = 548;
  const chainX = 824;

  // Determine recently active worker names from live events for animated packets
  const recentActive = new Map<string, string>();
  events.slice(-18).forEach((e) => {
    const wn = String(e.data?.worker_name || e.data?.from_worker || "");
    if (!wn) return;
    if (e.type === "task_requeued") recentActive.set(wn, "#f59e0b");
    else if (e.type === "task_completed") recentActive.set(wn, "#10b981");
    else if (e.type === "task_started") recentActive.set(wn, "#38bdf8");
  });

  const spacing = wList.length > 1 ? Math.min(58, (viewH - 72) / (wList.length - 1)) : 0;
  const startY = centerY - ((wList.length - 1) * spacing) / 2;

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${viewW} ${viewH}`} className="h-auto w-full" role="img" aria-label="Worker topology">
        <defs>
          <marker id="arrow-cyan" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#38bdf8" />
          </marker>
        </defs>

        {/* Control plane -> Queue */}
        <path
          d={`M ${ctrlX + 64} ${centerY} L ${queueX - 60} ${centerY}`}
          stroke="#263344"
          strokeWidth="2"
        />
        <path
          d={`M ${ctrlX + 64} ${centerY} L ${queueX - 60} ${centerY}`}
          stroke="#38bdf8"
          strokeWidth="1.8"
          strokeDasharray="6 6"
          className={queueDepth > 0 ? "animate-dash-flow" : "opacity-30"}
        />

        {/* Control plane -> Blockchain */}
        <path
          d={`M ${ctrlX} ${centerY - 36} C ${ctrlX} 22, ${chainX} 22, ${chainX} ${centerY - 38}`}
          fill="none"
          stroke={blockchainConnected ? "#10b981" : "#334155"}
          strokeWidth="1.2"
          strokeDasharray="4 6"
          opacity={blockchainConnected ? 0.5 : 0.3}
        />

        {/* Queue -> Workers links */}
        {wList.map((worker, i) => {
          const wy = startY + i * spacing;
          const isOnline = worker.status === "online";
          const isDegraded = worker.status === "degraded";
          const isOffline = worker.status === "offline";
          const stroke = isOffline ? "#ef4444" : isDegraded ? "#f59e0b" : worker.active_tasks > 0 ? "#38bdf8" : "#253142";
          const pathD = `M ${queueX + 60} ${centerY} C ${queueX + 118} ${centerY}, ${workerX - 180} ${wy}, ${workerX - 122} ${wy}`;
          const packetColor = recentActive.get(worker.name);
          const ledgerPath = `M ${workerX + 122} ${wy} C ${workerX + 165} ${wy}, ${chainX - 80} ${centerY}, ${chainX - 48} ${centerY}`;

          return (
            <g key={worker.id}>
              <path
                d={pathD}
                fill="none"
                stroke={stroke}
                strokeWidth={worker.active_tasks > 0 ? 2 : 1.4}
                strokeDasharray={isOffline ? "4 5" : worker.active_tasks > 0 ? "8 5" : undefined}
                opacity={isOffline ? 0.55 : 0.85}
                className={worker.active_tasks > 0 && isOnline ? "animate-dash-flow" : ""}
              />
              {packetColor && isOnline && (
                <circle r="3.5" fill={packetColor}>
                  <animateMotion dur="1.3s" repeatCount="indefinite" path={pathD} />
                </circle>
              )}
              <path
                d={ledgerPath}
                fill="none"
                stroke={isOnline ? "#1f2937" : "#171d26"}
                strokeWidth="1"
              />
            </g>
          );
        })}

        {/* Control Plane Node */}
        <g transform={`translate(${ctrlX}, ${centerY})`}>
          <rect x="-64" y="-36" width="128" height="72" rx="8" fill="#121821" stroke="#2c3a4f" strokeWidth="1.5" />
          <text x="0" y="-11" textAnchor="middle" fill="#38bdf8" fontSize="9.5" fontFamily="JetBrains Mono">
            CONTROL PLANE
          </text>
          <text x="0" y="7" textAnchor="middle" fill="#e6edf3" fontSize="12" fontWeight="600">
            FastAPI API
          </text>
          <text x="0" y="22" textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono">
            Heartbeat Monitor
          </text>
        </g>

        {/* Queue Node */}
        <g transform={`translate(${queueX}, ${centerY})`}>
          <rect x="-60" y="-36" width="120" height="72" rx="8" fill="#121821" stroke="#2c3a4f" strokeWidth="1.5" />
          <text x="0" y="-11" textAnchor="middle" fill="#f59e0b" fontSize="9.5" fontFamily="JetBrains Mono">
            TASK BROKER
          </text>
          <text x="0" y="7" textAnchor="middle" fill="#e6edf3" fontSize="12" fontWeight="600">
            Redis + RQ
          </text>
          <text x="0" y="22" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono">
            depth: {queueDepth}
          </text>
        </g>

        {/* Worker Nodes */}
        {wList.length === 0 ? (
          <text x={workerX} y={centerY} textAnchor="middle" fill="#64748b" fontSize="12" fontFamily="JetBrains Mono">
            No workers registered yet
          </text>
        ) : (
          wList.map((worker, i) => {
            const wy = startY + i * spacing;
            const isOnline = worker.status === "online";
            const isDegraded = worker.status === "degraded";
            const border = isOnline ? (worker.active_tasks > 0 ? "#38bdf8" : "#10b981") : isDegraded ? "#f59e0b" : "#ef4444";
            const dot = isOnline ? "#10b981" : isDegraded ? "#f59e0b" : "#ef4444";

            return (
              <g
                key={worker.id}
                transform={`translate(${workerX}, ${wy})`}
                onClick={() => onWorkerClick?.(worker)}
                className="cursor-pointer"
              >
                <rect
                  x="-122"
                  y="-22"
                  width="244"
                  height="44"
                  rx="7"
                  fill={worker.status === "offline" ? "#1a1114" : "#111720"}
                  stroke={border}
                  strokeWidth="1.2"
                />
                <circle cx="-106" cy="0" r="4" fill={dot} />
                <text x="-94" y="-3" fill="#e6edf3" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="600">
                  {worker.name}
                </text>
                <text x="-94" y="11" fill="#7c8da5" fontSize="9" fontFamily="JetBrains Mono">
                  {worker.status.toUpperCase()} · {timeAgo(worker.last_heartbeat_at)}
                </text>
                <text x="110" y="-3" textAnchor="end" fill="#cbd5e1" fontSize="10" fontFamily="JetBrains Mono">
                  {worker.completed_tasks} done
                </text>
                <text x="110" y="11" textAnchor="end" fill={worker.active_tasks > 0 ? "#38bdf8" : "#64748b"} fontSize="9" fontFamily="JetBrains Mono">
                  {worker.active_tasks}/{worker.concurrency} · {worker.cpu_percent.toFixed(0)}% cpu
                </text>
              </g>
            );
          })
        )}

        {/* Blockchain Ledger Node */}
        <g transform={`translate(${chainX}, ${centerY})`}>
          <rect
            x="-48"
            y="-38"
            width="96"
            height="76"
            rx="8"
            fill="#121821"
            stroke={blockchainConnected ? "#10b981" : "#334155"}
            strokeWidth="1.4"
          />
          <text
            x="0"
            y="-13"
            textAnchor="middle"
            fill={blockchainConnected ? "#10b981" : "#64748b"}
            fontSize="9.5"
            fontFamily="JetBrains Mono"
          >
            HARDHAT
          </text>
          <text x="0" y="5" textAnchor="middle" fill="#e6edf3" fontSize="11.5" fontWeight="600">
            Registry
          </text>
          <text x="0" y="21" textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono">
            {blockchainConnected ? "SYNCED" : "OFFLINE"}
          </text>
        </g>
      </svg>
    </div>
  );
};
