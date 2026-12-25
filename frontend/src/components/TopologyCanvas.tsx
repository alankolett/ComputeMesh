import React from "react";
import type { LiveEvent, Worker } from "../types";
import { timeAgo } from "../lib/format";

interface TopologyCanvasProps {
  workers: Worker[];
  events: LiveEvent[];
  queueDepth: number;
  blockchainConnected: boolean;
  height?: number;
  selectedWorkerId?: string | null;
  onWorkerClick?: (worker: Worker) => void;
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  workers,
  events,
  queueDepth,
  blockchainConnected,
  height = 310,
  selectedWorkerId,
  onWorkerClick,
}) => {
  const wList = workers.length > 0 ? workers.slice(0, 6) : [];
  const viewW = 900;
  const viewH = height;
  const centerY = viewH / 2;

  const ctrlX = 86;
  const queueX = 270;
  const workerX = 556;
  const chainX = 830;

  const recentActive = new Map<string, string>();
  events.slice(-24).forEach((e) => {
    const wn = String(e.data?.worker_name || e.data?.from_worker || "");
    if (!wn) return;
    if (e.type === "task_requeued") recentActive.set(wn, "#f59e0b");
    else if (e.type === "task_completed") recentActive.set(wn, "#10b981");
    else if (e.type === "task_started") recentActive.set(wn, "#e4e4e7");
  });

  const spacing = wList.length > 1 ? Math.min(54, (viewH - 56) / (wList.length - 1)) : 0;
  const startY = centerY - ((wList.length - 1) * spacing) / 2;

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${viewW} ${viewH}`} className="h-auto w-full" role="img" aria-label="Cluster topology">
        {/* Control -> Queue */}
        <line x1={ctrlX + 62} y1={centerY} x2={queueX - 60} y2={centerY} stroke="#2c2c32" strokeWidth="1.2" />
        {queueDepth > 0 && (
          <line
            x1={ctrlX + 62}
            y1={centerY}
            x2={queueX - 60}
            y2={centerY}
            stroke="#fafafa"
            strokeWidth="1.2"
            strokeDasharray="4 6"
            className="animate-dash-flow"
          />
        )}

        {/* Queue -> Workers -> Registry */}
        {wList.map((worker, i) => {
          const wy = startY + i * spacing;
          const isOnline = worker.status === "online";
          const isOffline = worker.status === "offline";
          const isDegraded = worker.status === "degraded";
          const pathD = `M ${queueX + 60} ${centerY} C ${queueX + 125} ${centerY}, ${workerX - 185} ${wy}, ${workerX - 122} ${wy}`;
          const chainPath = `M ${workerX + 122} ${wy} C ${workerX + 170} ${wy}, ${chainX - 85} ${centerY}, ${chainX - 52} ${centerY}`;
          const stroke = isOffline ? "#7f1d1d" : isDegraded ? "#78350f" : worker.active_tasks > 0 ? "#a1a1aa" : "#27272a";
          const dotColor = recentActive.get(worker.name);

          return (
            <g key={worker.id}>
              <path
                d={pathD}
                fill="none"
                stroke={stroke}
                strokeWidth="1.1"
                strokeDasharray={isOffline ? "3 4" : undefined}
              />
              {dotColor && isOnline && (
                <circle r="2.5" fill={dotColor}>
                  <animateMotion dur="1.4s" repeatCount="indefinite" path={pathD} />
                </circle>
              )}
              <path d={chainPath} fill="none" stroke="#1f1f24" strokeWidth="1" />
            </g>
          );
        })}

        {/* Control plane node */}
        <g transform={`translate(${ctrlX}, ${centerY})`}>
          <rect x="-62" y="-32" width="124" height="64" rx="5" fill="#141417" stroke="#2c2c32" strokeWidth="1" />
          <text x="-50" y="-6" fill="#fafafa" fontSize="11.5" fontFamily="IBM Plex Sans" fontWeight="500">
            fastapi
          </text>
          <text x="-50" y="12" fill="#71717a" fontSize="9.5" fontFamily="JetBrains Mono">
            control plane
          </text>
        </g>

        {/* Broker node */}
        <g transform={`translate(${queueX}, ${centerY})`}>
          <rect x="-60" y="-32" width="120" height="64" rx="5" fill="#141417" stroke="#2c2c32" strokeWidth="1" />
          <text x="-48" y="-6" fill="#fafafa" fontSize="11.5" fontFamily="IBM Plex Sans" fontWeight="500">
            redis + rq
          </text>
          <text x="-48" y="12" fill="#71717a" fontSize="9.5" fontFamily="JetBrains Mono">
            queued: {queueDepth}
          </text>
        </g>

        {/* Worker nodes */}
        {wList.length === 0 ? (
          <text x={workerX} y={centerY} textAnchor="middle" fill="#52525b" fontSize="11" fontFamily="JetBrains Mono">
            no workers connected
          </text>
        ) : (
          wList.map((worker, i) => {
            const wy = startY + i * spacing;
            const isSelected = selectedWorkerId === worker.id;
            const dot =
              worker.status === "online" ? "#10b981" : worker.status === "degraded" ? "#f59e0b" : "#ef4444";
            const border = isSelected
              ? "#fafafa"
              : worker.status === "offline"
                ? "#7f1d1d"
                : "#26262b";
            const slots = Math.min(worker.concurrency, 4);

            return (
              <g
                key={worker.id}
                transform={`translate(${workerX}, ${wy})`}
                onClick={() => onWorkerClick?.(worker)}
                className="cursor-pointer"
              >
                <rect
                  x="-122"
                  y="-20"
                  width="244"
                  height="40"
                  rx="5"
                  fill={isSelected ? "#1c1c21" : "#121215"}
                  stroke={border}
                  strokeWidth="1"
                />
                <circle cx="-106" cy="0" r="3" fill={dot} />
                <text x="-94" y="-3" fill="#f4f4f5" fontSize="11" fontFamily="JetBrains Mono" fontWeight="500">
                  {worker.name}
                </text>
                <text x="-94" y="10" fill="#71717a" fontSize="8.5" fontFamily="JetBrains Mono">
                  {worker.cpu_percent.toFixed(0)}% · {worker.memory_mb.toFixed(0)}MB · {timeAgo(worker.last_heartbeat_at)}
                </text>

                <text x="110" y="-3" textAnchor="end" fill="#e4e4e7" fontSize="10" fontFamily="JetBrains Mono">
                  {worker.completed_tasks}
                </text>
                <g transform="translate(110, 4)">
                  {Array.from({ length: slots }).map((_, idx) => (
                    <rect
                      key={idx}
                      x={-(slots - idx) * 8 + 1}
                      y="0"
                      width="6"
                      height="5"
                      rx="1"
                      fill={idx < worker.active_tasks ? "#fafafa" : "#27272a"}
                    />
                  ))}
                </g>
              </g>
            );
          })
        )}

        {/* Registry node */}
        <g transform={`translate(${chainX}, ${centerY})`}>
          <rect
            x="-52"
            y="-32"
            width="104"
            height="64"
            rx="5"
            fill="#141417"
            stroke={blockchainConnected ? "#27272a" : "#7f1d1d"}
            strokeWidth="1"
          />
          <circle cx="-38" cy="-6" r="3" fill={blockchainConnected ? "#10b981" : "#ef4444"} />
          <text x="-28" y="-3" fill="#fafafa" fontSize="11" fontFamily="IBM Plex Sans" fontWeight="500">
            registry
          </text>
          <text x="-38" y="13" fill="#71717a" fontSize="9.5" fontFamily="JetBrains Mono">
            hardhat:31337
          </text>
        </g>
      </svg>
    </div>
  );
};
