import React from "react";

const DOT_MAP: Record<string, string> = {
  online: "bg-emerald-500",
  completed: "bg-emerald-500",
  confirmed: "bg-emerald-500",
  matched: "bg-emerald-500",
  verified: "bg-emerald-500",
  accepted: "bg-emerald-500",
  reverified: "bg-zinc-200",
  reverified_match: "bg-zinc-200",

  running: "bg-emerald-400 animate-pulse",
  verifying: "bg-amber-400 animate-pulse",
  pending: "bg-amber-400",
  retrying: "bg-amber-400",
  degraded: "bg-amber-500",
  warning: "bg-amber-500",
  duplicate_rejected: "bg-amber-500",
  stale_rejected: "bg-amber-500",

  offline: "bg-red-500",
  failed: "bg-red-500",
  mismatch: "bg-red-500",
  reverified_failed: "bg-red-500",
  tampered: "bg-red-500",
  critical: "bg-red-500",
  error: "bg-red-500",

  queued: "bg-zinc-500",
  cancelled: "bg-zinc-600",
  info: "bg-zinc-400",
};

const TEXT_MAP: Record<string, string> = {
  offline: "text-red-400",
  failed: "text-red-400",
  mismatch: "text-red-400",
  critical: "text-red-400",
  error: "text-red-400",
  degraded: "text-amber-400",
  warning: "text-amber-400",
  pending: "text-amber-400",
  verifying: "text-amber-400",
  duplicate_rejected: "text-amber-400",
  stale_rejected: "text-amber-400",
  cancelled: "text-zinc-500",
  queued: "text-zinc-400",
};

export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const key = status.toLowerCase();
  const dot = DOT_MAP[key] || "bg-zinc-500";
  const textTone = TEXT_MAP[key] || "text-zinc-200";
  const text = (label || status).replace(/_/g, " ").toLowerCase();

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium ${textTone}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
      <span>{text}</span>
    </span>
  );
};
