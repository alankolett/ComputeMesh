import React, { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { TaskItem, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { MetricCard } from "../components/MetricCard";
import { StatusBadge } from "../components/StatusBadge";
import { CopyButton } from "../components/CopyButton";
import { formatDateTime, shortHash } from "../lib/format";

/** Highlights exact diverged hex characters when primary and verifier SHA-256 differ. */
const HashDiffLine: React.FC<{ hash: string | null; reference: string }> = ({ hash, reference }) => {
  if (!hash) return <span className="text-zinc-600">awaiting…</span>;
  const display = hash.slice(0, 20);
  const refPrefix = reference.slice(0, 20);
  if (hash === reference) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-zinc-300">
        {shortHash(hash, 10, 6)}
        <CopyButton value={hash} />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10.5px]" title={hash}>
      <span>
        {display.split("").map((ch, idx) => (
          <span
            key={idx}
            className={
              ch !== refPrefix[idx]
                ? "rounded-[2px] bg-red-950/80 px-[0.5px] text-red-300"
                : "text-zinc-400"
            }
          >
            {ch}
          </span>
        ))}
        <span className="text-zinc-600">…</span>
      </span>
      <CopyButton value={hash} />
    </span>
  );
};

export const VerificationPage: React.FC<{ onSelectTask: (taskId: string) => void }> = ({ onSelectTask }) => {
  const [summary, setSummary] = useState({ total: 0, matched: 0, reverified_match: 0, mismatch: 0, pending: 0 });
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [completedTasks, setCompletedTasks] = useState<TaskItem[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [v, t] = await Promise.all([
        api.verifications(),
        api.tasks({ status: "completed", limit: 30 }),
      ]);
      setSummary(v.summary);
      setRecords(v.records);
      setCompletedTasks(t);
      setError(null);
      setSelectedTaskId(current => t.some(task => task.id === current) ? current : t[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    loadData();
    const timer = window.setInterval(loadData, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const trigger = async (injectTamper: boolean) => {
    if (!selectedTaskId) return;
    setBusy(true);
    setError(null);
    try {
      await api.triggerVerification(selectedTaskId, injectTamper);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-view space-y-5">
      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Matched hashes" value={summary.matched} />
        <MetricCard label="Re-verified resolved" value={summary.reverified_match} />
        <MetricCard
          label="Mismatches flagged"
          value={summary.mismatch}
          accent={summary.mismatch > 0 ? "rose" : "default"}
        />
        <MetricCard
          label="Pending verification"
          value={summary.pending}
          accent={summary.pending > 0 ? "amber" : "default"}
        />
      </section>

      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="text-[13px] font-medium text-zinc-100">Dual-worker verification & tamper injection</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Re-executes any completed task on a separate worker. <strong className="text-zinc-300">Inject tamper</strong>{" "}
              flips 1 pixel byte so you can watch character-level SHA-256 mismatch detection trigger automatic
              3rd-worker tie-breaker re-verification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="max-w-[260px] rounded-[4px] border border-[#2e2e33] bg-[#09090b] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 focus:border-zinc-400 focus:outline-none"
            >
              {completedTasks.length === 0 ? (
                <option value="">No completed tasks</option>
              ) : (
                completedTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.task_index} ({t.task_type}) — {shortHash(t.canonical_hash, 6, 4)}
                  </option>
                ))
              )}
            </select>
            <button
              disabled={!selectedTaskId || busy}
              onClick={() => trigger(false)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2e2e33] bg-[#141417] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-800/70 hover:text-emerald-300 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Clean verify
            </button>
            <button
              id="btn-inject-tamper"
              disabled={!selectedTaskId || busy}
              onClick={() => trigger(true)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-red-900/70 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/50 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Inject tamper
            </button>
          </div>
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-[#232327] px-4 py-2.5">
          <h3 className="text-[12px] font-medium text-zinc-200">Canonical SHA-256 audit matrix</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#232327] bg-[#141417] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Task</th>
                <th className="px-4 py-2 font-medium">Primary worker / hash</th>
                <th className="px-4 py-2 font-medium">Verifier diff</th>
                <th className="px-4 py-2 font-medium">Re-verifier (tie-break)</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Notes</th>
                <th className="px-4 py-2 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b1b1f] font-mono text-[11px]">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center font-mono text-[11px] text-zinc-500">
                    No verification records yet. Run a job with verification sampling or trigger one above.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onSelectTask(r.task_id)}
                    className="cursor-pointer transition-colors hover:bg-[#141417]"
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-300">{shortHash(r.task_id, 6, 4)}</td>
                    <td className="px-4 py-2.5">
                      <div className="text-zinc-200">{r.primary_worker_name}</div>
                      <HashDiffLine hash={r.primary_hash} reference={r.primary_hash} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-zinc-200">{r.verifier_worker_name || "awaiting…"}</div>
                      <HashDiffLine hash={r.verifier_hash} reference={r.primary_hash} />
                    </td>
                    <td className="px-4 py-2.5">
                      {r.reverifier_worker_name ? (
                        <>
                          <div className="text-zinc-200">{r.reverifier_worker_name}</div>
                          <div className="text-[10px] text-zinc-400">{shortHash(r.reverifier_hash, 10, 6)}</div>
                        </>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 font-sans text-xs text-zinc-400" title={r.notes || ""}>
                      {r.notes || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[10px] text-zinc-500">
                      {formatDateTime(r.verified_at || r.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
