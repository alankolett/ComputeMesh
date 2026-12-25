import React, { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { TaskItem, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { MetricCard } from "../components/MetricCard";
import { StatusBadge } from "../components/StatusBadge";
import { formatDateTime, shortHash } from "../lib/format";

export const VerificationPage: React.FC<{ onSelectTask: (taskId: string) => void }> = ({ onSelectTask }) => {
  const [summary, setSummary] = useState({ total: 0, matched: 0, reverified_match: 0, mismatch: 0, pending: 0 });
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [completedTasks, setCompletedTasks] = useState<TaskItem[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    const [v, t] = await Promise.all([
      api.verifications(),
      api.tasks({ status: "completed", limit: 30 }),
    ]);
    setSummary(v.summary);
    setRecords(v.records);
    setCompletedTasks(t);
    if (!selectedTaskId && t.length > 0) setSelectedTaskId(t[0].id);
  };

  useEffect(() => {
    loadData();
    const timer = window.setInterval(loadData, 2500);
    return () => window.clearInterval(timer);
  }, []);

  const trigger = async (injectTamper: boolean) => {
    if (!selectedTaskId) return;
    setBusy(true);
    try {
      await api.triggerVerification(selectedTaskId, injectTamper);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Matched Hashes" value={summary.matched} accent="emerald" />
        <MetricCard label="Re-Verified Resolved" value={summary.reverified_match} accent="sky" />
        <MetricCard label="Mismatches Flagged" value={summary.mismatch} accent={summary.mismatch > 0 ? "rose" : "default"} />
        <MetricCard label="Pending Verification" value={summary.pending} accent="amber" />
      </section>

      <section className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Manual Dual-Worker Verification & Tamper Test</h2>
            <p className="text-xs text-slate-400">
              Dispatch any completed task to an independent worker. Inject tamper flips one output byte to prove SHA-256
              mismatch detection and automatic 3rd-worker re-verification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="rounded border border-borderc bg-[#0b0f15] px-2.5 py-1.5 font-mono text-xs text-slate-200"
            >
              {completedTasks.length === 0 ? (
                <option value="">No completed tasks</option>
              ) : (
                completedTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    Task #{t.task_index} ({t.task_type}) — {shortHash(t.canonical_hash, 6, 4)}
                  </option>
                ))
              )}
            </select>
            <button
              disabled={!selectedTaskId || busy}
              onClick={() => trigger(false)}
              className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Clean Verify
            </button>
            <button
              id="btn-inject-tamper"
              disabled={!selectedTaskId || busy}
              onClick={() => trigger(true)}
              className="inline-flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Inject Tamper
            </button>
          </div>
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-borderc px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-100">Canonical SHA-256 Verification Audit Trail</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Task</th>
                <th className="px-4 py-2.5">Primary Worker / Hash</th>
                <th className="px-4 py-2.5">Verifier Worker / Hash</th>
                <th className="px-4 py-2.5">Re-Verifier</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Notes</th>
                <th className="px-4 py-2.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc/60 font-mono text-[11px]">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center font-sans text-slate-500">
                    No verification records yet. Run a job with verification sampling or trigger one above.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onSelectTask(r.task_id)}
                    className="cursor-pointer hover:bg-elevated/40"
                  >
                    <td className="px-4 py-2.5 text-sky-400">{shortHash(r.task_id, 6, 4)}</td>
                    <td className="px-4 py-2.5">
                      <div className="text-slate-200">{r.primary_worker_name}</div>
                      <div className="text-[10px] text-emerald-400">{shortHash(r.primary_hash, 10, 6)}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-slate-200">{r.verifier_worker_name || "awaiting…"}</div>
                      <div
                        className={`text-[10px] ${
                          r.verifier_hash && r.verifier_hash !== r.primary_hash ? "text-rose-400" : "text-emerald-400"
                        }`}
                      >
                        {shortHash(r.verifier_hash, 10, 6)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.reverifier_worker_name ? (
                        <>
                          <div className="text-slate-200">{r.reverifier_worker_name}</div>
                          <div className="text-[10px] text-sky-400">{shortHash(r.reverifier_hash, 10, 6)}</div>
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 font-sans text-xs text-slate-400" title={r.notes || ""}>
                      {r.notes || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[10px] text-slate-500">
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
