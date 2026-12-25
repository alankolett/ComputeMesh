import React from "react";
import type { LiveEvent } from "../types";
import { formatTime } from "../lib/format";

const EVENT_COLORS: Record<string, string> = {
  task_completed: "text-emerald-400",
  task_started: "text-sky-400",
  task_requeued: "text-amber-400",
  worker_offline: "text-rose-400",
  disconnect_simulated: "text-amber-400",
  worker_updated: "text-slate-300",
  worker_recovered: "text-emerald-400",
  verification_updated: "text-sky-300",
  duplicate_rejected: "text-amber-400",
  blockchain_recorded: "text-emerald-300",
  job_created: "text-sky-300",
  job_completed: "text-emerald-400",
  demo_started: "text-sky-300",
};

function summarizeEvent(evt: LiveEvent): string {
  const d = evt.data || {};
  switch (evt.type) {
    case "task_started":
      return `task #${d.task_index} → ${d.worker_name} (${d.task_type})`;
    case "task_completed":
      return `task #${d.task_index} done by ${d.worker_name} (${d.duration_ms}ms) [${d.job_completed}/${d.job_total}]`;
    case "task_requeued":
      return `task #${d.task_index} recovered from ${d.from_worker} (retry #${d.attempt_next}, backoff ${d.backoff_seconds}s)`;
    case "worker_offline":
      return `${d.name} marked OFFLINE after ${d.elapsed_seconds}s missed heartbeats`;
    case "disconnect_simulated":
      return `disconnect simulation sent to ${d.name} (${d.duration_seconds ?? "∞"}s)`;
    case "worker_heartbeat":
      return `${d.name} hb cpu=${d.cpu_percent}% active=${d.active_tasks}`;
    case "verification_updated":
      return `verify status=${d.status} match=${String(d.hash_match)}`;
    case "verification_queued":
      return `independent verify queued for task #${d.task_index}${d.inject_tamper ? " (tamper)" : ""}`;
    case "duplicate_rejected":
      return `duplicate completion rejected for task #${d.task_index} from ${d.worker_name}`;
    case "blockchain_recorded":
      return `on-chain tx confirmed block #${d.block_number} (${String(d.tx_hash || "").slice(0, 12)}…)`;
    case "job_created":
      return `job "${d.title}" queued (${d.total_tasks} tasks via ${d.queue_backend})`;
    case "job_completed":
      return `job finished: ${d.completed_tasks} ok, ${d.retried_tasks} retried, ${d.simulated_credits} sim credits`;
    case "demo_started":
      return `flagship demo launched (${d.total_tasks} tasks, target disconnect: ${d.target_worker_name})`;
    default:
      return JSON.stringify(d).slice(0, 110);
  }
}

export const EventFeed: React.FC<{ events: LiveEvent[]; maxItems?: number; compact?: boolean }> = ({
  events,
  maxItems = 18,
  compact = false,
}) => {
  const visible = events
    .filter((e) => e.type !== "worker_heartbeat")
    .slice(-maxItems)
    .reverse();

  return (
    <div className={`font-mono text-[11px] ${compact ? "space-y-1.5" : "space-y-2"}`}>
      {visible.length === 0 ? (
        <div className="py-6 text-center text-slate-500">
          Waiting for live execution events…
        </div>
      ) : (
        visible.map((evt, idx) => (
          <div
            key={`${evt.timestamp}-${evt.type}-${idx}`}
            className="flex items-start gap-2.5 rounded border border-borderc/60 bg-[#0b0f15] px-2.5 py-1.5"
          >
            <span className="shrink-0 text-slate-500 tabular-nums">{formatTime(evt.timestamp)}</span>
            <span className={`shrink-0 font-medium uppercase ${EVENT_COLORS[evt.type] || "text-slate-300"}`}>
              {evt.type}
            </span>
            <span className="truncate text-slate-300">{summarizeEvent(evt)}</span>
          </div>
        ))
      )}
    </div>
  );
};
