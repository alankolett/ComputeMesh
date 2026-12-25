import React, { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { TaskItem, TaskResult, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState } from "../components/EmptyState";
import { formatBytes, formatDateTime, formatMs, shortHash } from "../lib/format";

export const TaskDetailPage: React.FC<{ initialTaskId?: string | null }> = ({ initialTaskId }) => {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId || null);
  const [detail, setDetail] = useState<{
    task: TaskItem;
    assigned_worker_name: string | null;
    payload: Record<string, unknown>;
    results: TaskResult[];
    verifications: VerificationRecord[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.tasks({ limit: 80 }).then((list) => {
      setTasks(list);
      if (!selectedId && list.length > 0) setSelectedId(list[0].id);
    });
  }, []);

  useEffect(() => {
    if (initialTaskId) setSelectedId(initialTaskId);
  }, [initialTaskId]);

  const loadDetail = (id: string) => {
    api.taskDetail(id).then(setDetail).catch(() => {});
  };

  useEffect(() => {
    if (!selectedId) return;
    loadDetail(selectedId);
    const t = window.setInterval(() => loadDetail(selectedId), 2500);
    return () => window.clearInterval(t);
  }, [selectedId]);

  const handleVerify = async (injectTamper: boolean) => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.triggerVerification(selectedId, injectTamper);
      loadDetail(selectedId);
    } finally {
      setBusy(false);
    }
  };

  if (tasks.length === 0) {
    return (
      <EmptyState
        title="No task executions yet"
        description="Run a job or launch the flagship 100-task demo to inspect individual tasks, hashes, and image previews."
      />
    );
  }

  const previewResult = detail?.results.find((r) => r.preview_png_b64);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <div className="panel overflow-hidden xl:col-span-4">
        <div className="border-b border-borderc px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Recent Tasks ({tasks.length})
        </div>
        <div className="max-h-[640px] divide-y divide-borderc/60 overflow-y-auto">
          {tasks.map((t) => (
            <button
              key={t.id}
              onClick={() => setSelectedId(t.id)}
              className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition-colors ${
                t.id === selectedId ? "bg-elevated" : "hover:bg-elevated/40"
              }`}
            >
              <div>
                <div className="font-mono font-medium text-slate-200">
                  Task #{t.task_index} <span className="text-slate-500">({t.task_type})</span>
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  attempts: {t.attempt_count} · {formatMs(t.execution_duration_ms)}
                </div>
              </div>
              <StatusBadge status={t.status} />
            </button>
          ))}
        </div>
      </div>

      <div className="panel p-5 xl:col-span-8">
        {!detail ? (
          <div className="py-16 text-center text-xs text-slate-500">Select a task to inspect execution metadata.</div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borderc pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-base font-semibold text-slate-100">
                    Task #{detail.task.task_index}
                  </h2>
                  <StatusBadge status={detail.task.status} />
                  {detail.task.verification_status !== "none" && (
                    <StatusBadge status={detail.task.verification_status} />
                  )}
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  id: {detail.task.id} · worker: {detail.assigned_worker_name || "unassigned"}
                </div>
              </div>
              {detail.task.status === "completed" && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={busy}
                    onClick={() => handleVerify(false)}
                    className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Verify Independently
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => handleVerify(true)}
                    className="inline-flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" /> Inject Tamper Test
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="panel-elevated flex flex-col items-center justify-center p-4 md:col-span-4">
                {previewResult?.preview_png_b64 ? (
                  <>
                    <img
                      src={`data:image/png;base64,${previewResult.preview_png_b64}`}
                      alt={`Output preview for task ${detail.task.task_index}`}
                      className="h-36 w-36 rounded border border-borderc object-cover"
                    />
                    <span className="mt-2 font-mono text-[10px] text-slate-500">
                      Canonical Output Preview (128px)
                    </span>
                  </>
                ) : (
                  <div className="py-10 text-center font-mono text-[11px] text-slate-500">
                    Preview thumbnail retained for sampled tasks
                  </div>
                )}
              </div>

              <div className="space-y-2.5 md:col-span-8">
                <div className="panel-elevated p-3 font-mono text-[11px]">
                  <div className="text-[10px] uppercase text-slate-500">Canonical SHA-256 Hash</div>
                  <div className="mt-1 break-all text-emerald-400">
                    {detail.task.canonical_hash || "pending execution"}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Attempts</div>
                    <div className="mt-1 text-slate-100">
                      {detail.task.attempt_count}/{detail.task.max_retries}
                    </div>
                  </div>
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Duration</div>
                    <div className="mt-1 text-slate-100">{formatMs(detail.task.execution_duration_ms)}</div>
                  </div>
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Chunk</div>
                    <div className="mt-1 text-slate-100">#{detail.task.chunk_index}</div>
                  </div>
                </div>
                {detail.task.error_message && (
                  <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-300">
                    {detail.task.error_message}
                  </div>
                )}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Submission & Attempt Audit ({detail.results.length})
              </h3>
              <div className="overflow-x-auto rounded border border-borderc">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Worker</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">SHA-256</th>
                      <th className="px-3 py-2">Size / Time</th>
                      <th className="px-3 py-2 text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borderc/60 font-mono text-[11px]">
                    {detail.results.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                          No submissions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      detail.results.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 text-slate-200">{r.worker_name}</td>
                          <td className="px-3 py-2 text-slate-400">{r.submission_role}</td>
                          <td className="px-3 py-2">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="px-3 py-2 text-slate-300">{shortHash(r.output_hash, 10, 6)}</td>
                          <td className="px-3 py-2 text-slate-400">
                            {formatBytes(r.output_size_bytes)} · {formatMs(r.execution_duration_ms)}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-500">{formatDateTime(r.submitted_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
