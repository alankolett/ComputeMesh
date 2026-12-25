import React from "react";

const TONE_MAP: Record<string, string> = {
  online: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  completed: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  confirmed: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  matched: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  verified: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  reverified: "bg-sky-500/10 text-sky-400 border-sky-500/30",
  reverified_match: "bg-sky-500/10 text-sky-400 border-sky-500/30",
  accepted: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",

  running: "bg-sky-500/10 text-sky-400 border-sky-500/30",
  queued: "bg-slate-500/10 text-slate-300 border-slate-500/30",
  pending: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  verifying: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  retrying: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  degraded: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  warning: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  duplicate_rejected: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  stale_rejected: "bg-amber-500/10 text-amber-400 border-amber-500/30",

  offline: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  failed: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  mismatch: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  reverified_failed: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  tampered: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  critical: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  error: "bg-rose-500/10 text-rose-400 border-rose-500/30",
  cancelled: "bg-slate-600/10 text-slate-400 border-slate-600/30",
  info: "bg-sky-500/10 text-sky-400 border-sky-500/30",
};

const DOT_MAP: Record<string, string> = {
  online: "bg-emerald-400",
  completed: "bg-emerald-400",
  confirmed: "bg-emerald-400",
  matched: "bg-emerald-400",
  verified: "bg-emerald-400",
  running: "bg-sky-400 animate-pulse",
  verifying: "bg-amber-400 animate-pulse",
  pending: "bg-amber-400",
  degraded: "bg-amber-400",
  offline: "bg-rose-500",
  failed: "bg-rose-500",
  mismatch: "bg-rose-500",
  critical: "bg-rose-500",
  reverified_match: "bg-sky-400",
  reverified: "bg-sky-400",
};

export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const key = status.toLowerCase();
  const tone = TONE_MAP[key] || "bg-slate-500/10 text-slate-300 border-slate-500/30";
  const dot = DOT_MAP[key] || "bg-slate-400";
  const text = (label || status).replace(/_/g, " ");

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {text}
    </span>
  );
};
