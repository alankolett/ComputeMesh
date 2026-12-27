import React from "react";
import type { LiveEvent } from "../types";
import { formatTime } from "../lib/format";

const TAG_TONE: Record<string, string> = {
  task_completed: "text-zinc-200",
  task_started: "text-zinc-400",
  task_requeued: "text-amber-400",
  worker_offline: "text-red-400",
  disconnect_simulated: "text-amber-400",
  worker_recovered: "text-emerald-400",
  verification_updated: "text-zinc-200",
  duplicate_rejected: "text-amber-400",
  blockchain_recorded: "text-emerald-400",
  job_created: "text-zinc-300",
  job_completed: "text-emerald-400",
  demo_started: "text-zinc-200",
};

function summarizeEvent(evt: LiveEvent): string {
  const d = evt.data || {};
  switch (evt.type) {
    case "task_started":
      return `#${d.task_index} → ${d.worker_name} (${d.task_type})`;
    case "task_completed":
      return `#${d.task_index} ${d.worker_name} ${d.duration_ms}ms [${d.job_completed}/${d.job_total}]`;
    case "task_requeued":
      return `#${d.task_index} requeued from ${d.from_worker} (attempt ${d.attempt_next}, +${d.backoff_seconds}s)`;
    case "worker_offline":
      return `${d.name || d.worker_name} offline${d.elapsed_seconds ? ` (${d.elapsed_seconds}s missed hb)` : ""}`;
    case "worker_recovered":
      return `${d.name || d.worker_name} online`;
    case "heartbeat_missed":
      return `${d.name || d.worker_name} missed hb (${d.elapsed_seconds ?? "?"}s)`;
    case "disconnect_simulated":
      return `${d.name || d.worker_name} disconnect injected (${d.duration_seconds ?? "∞"}s)`;
    case "verification_updated":
      return `status=${d.status} match=${String(d.hash_match)}`;
    case "verification_queued":
      return `#${d.task_index} queued${d.inject_tamper ? " (tamper)" : ""}`;
    case "duplicate_rejected":
      return `#${d.task_index} rejected dupe from ${d.worker_name}`;
    case "blockchain_recorded":
      return `block #${d.block_number} ${String(d.tx_hash || "").slice(0, 12)}…`;
    case "job_created":
      return `${d.total_tasks} tasks enqueued (${d.queue_backend})`;
    case "job_updated":
      return `${d.completed_tasks ?? 0}/${d.total_tasks ?? "?"} tasks (${d.status})`;
    case "job_completed":
      return `${d.completed_tasks} ok · ${d.retried_tasks} retried · ${d.simulated_credits}cr`;
    case "demo_started":
      return `${d.total_tasks} tasks · drop ${d.target_worker_name}`;
    default:
      return JSON.stringify(d).slice(0, 90);
  }
}

export const EventFeed: React.FC<{ events: LiveEvent[]; maxItems?: number; compact?: boolean }> = ({
  events,
  maxItems = 18,
}) => {
  const visible = events
    .filter((e) => e.type !== "worker_heartbeat")
    .slice(-maxItems)
    .reverse();

  return (
    <div className="divide-y divide-[#1b1b1f] font-mono text-[11px]">
      {visible.length === 0 ? (
        <div className="py-10 text-center text-zinc-600">no events yet</div>
      ) : (
        visible.map((evt, idx) => (
          <div
            key={`${evt.timestamp}-${evt.type}-${idx}`}
            className="flex items-baseline gap-2.5 py-1.5"
          >
            <span className="shrink-0 tabular-nums text-zinc-600">{formatTime(evt.timestamp)}</span>
            <span className={`shrink-0 ${TAG_TONE[evt.type] || "text-zinc-400"}`}>
              {evt.type}
            </span>
            <span className="min-w-0 truncate text-zinc-400">{summarizeEvent(evt)}</span>
          </div>
        ))
      )}
    </div>
  );
};
