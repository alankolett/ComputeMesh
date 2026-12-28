import React, { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { TaskItem, TaskResult, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState } from "../components/EmptyState";
import { CopyButton } from "../components/CopyButton";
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
  const [error, setError] = useState<string | null>(null);

  const loadList = () => {
    api
      .tasks({ limit: 80 })
      .then((list) => {
        setTasks(list);
        setSelectedId(current => current ?? list[0]?.id ?? null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  useEffect(() => {
    loadList();
    const timer = window.setInterval(loadList, 4000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (initialTaskId) setSelectedId(initialTaskId);
  }, [initialTaskId]);

  const selected = React.useRef(selectedId);
  selected.current = selectedId;
  const latest = React.useRef(0);
  const loadDetail = (id: string) => {
    if (selected.current !== id) return;
    const request = ++latest.current;
    api
      .taskDetail(id)
      .then((d) => {
        if (request !== latest.current) return;
        setDetail(d);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  useEffect(() => {
    if (!selectedId) return;
    setDetail(null);
    loadDetail(selectedId);
    const t = window.setInterval(() => loadDetail(selectedId), 2500);
    return () => window.clearInterval(t);
  }, [selectedId]);

  const handleVerify = async (injectTamper: boolean) => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      await api.triggerVerification(selectedId, injectTamper);
      loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
    <div className="animate-view space-y-4">
      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel overflow-hidden xl:col-span-4">
          <div className="border-b border-[#232327] px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-wider text-zinc-500">
            Recent tasks ({tasks.length})
          </div>
          <div className="max-h-[640px] divide-y divide-[#1b1b1f] overflow-y-auto">
            {tasks.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition-colors ${
                  t.id === selectedId ? "bg-[#19191e]" : "hover:bg-[#141417]"
                }`}
              >
                <div>
                  <div className="font-mono font-medium text-zinc-200">
                    #{t.task_index} <span className="text-zinc-500">{t.task_type}</span>
                  </div>
                  <div className="font-mono text-[10px] text-zinc-500">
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
            <div className="py-16 text-center font-mono text-[11px] text-zinc-500">
              Select a task to inspect execution metadata.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#232327] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-mono text-[15px] font-medium text-zinc-100">
                      Task #{detail.task.task_index}
                    </h2>
                    <StatusBadge status={detail.task.status} />
                    {detail.task.verification_status !== "none" && (
                      <StatusBadge status={detail.task.verification_status} />
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
                    id: {detail.task.id} · worker: {detail.assigned_worker_name || "unassigned"}
                  </div>
                </div>
                {detail.task.status === "completed" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      disabled={busy}
                      onClick={() => handleVerify(false)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2e2e33] bg-[#141417] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-800/70 hover:text-emerald-300 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Verify independently
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => handleVerify(true)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-amber-900/70 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-950/50 disabled:opacity-50"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Inject tamper test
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
                        className="h-36 w-36 rounded-[4px] border border-[#2e2e33] object-cover"
                      />
                      <span className="mt-2 font-mono text-[10px] text-zinc-500">
                        canonical preview (128px)
                      </span>
                    </>
                  ) : (
                    <div className="py-10 text-center font-mono text-[10.5px] text-zinc-500">
                      preview retained for sampled tasks
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 md:col-span-8">
                  <div className="panel-elevated p-3 font-mono text-[11px]">
                    <div className="flex items-center justify-between text-[10px] uppercase text-zinc-500">
                      <span>Canonical SHA-256</span>
                      {detail.task.canonical_hash && <CopyButton value={detail.task.canonical_hash} />}
                    </div>
                    <div className="mt-1 break-all text-zinc-200">
                      {detail.task.canonical_hash || "pending execution"}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    <div className="panel-elevated p-2.5">
                      <div className="text-[10px] uppercase text-zinc-500">Attempts</div>
                      <div className="mt-1 text-zinc-100">
                        {detail.task.attempt_count}/{detail.task.max_retries}
                      </div>
                    </div>
                    <div className="panel-elevated p-2.5">
                      <div className="text-[10px] uppercase text-zinc-500">Duration</div>
                      <div className="mt-1 text-zinc-100">{formatMs(detail.task.execution_duration_ms)}</div>
                    </div>
                    <div className="panel-elevated p-2.5">
                      <div className="text-[10px] uppercase text-zinc-500">Chunk</div>
                      <div className="mt-1 text-zinc-100">#{detail.task.chunk_index}</div>
                    </div>
                  </div>
                  {detail.task.error_message && (
                    <div className="rounded-[4px] border border-amber-900/70 bg-amber-950/30 px-3 py-2 font-mono text-[11px] text-amber-300">
                      {detail.task.error_message}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Submission & attempt audit ({detail.results.length})
                </h3>
                <div className="overflow-x-auto rounded-[5px] border border-[#232327]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#232327] bg-[#141417] font-mono text-[10px] uppercase text-zinc-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Worker</th>
                        <th className="px-3 py-2 font-medium">Role</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">SHA-256</th>
                        <th className="px-3 py-2 font-medium">Size / Time</th>
                        <th className="px-3 py-2 text-right font-medium">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1b1b1f] font-mono text-[11px]">
                      {detail.results.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-6 text-center text-zinc-500">
                            No submissions recorded yet.
                          </td>
                        </tr>
                      ) : (
                        detail.results.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 text-zinc-200">{r.worker_name}</td>
                            <td className="px-3 py-2 text-zinc-400">{r.submission_role}</td>
                            <td className="px-3 py-2">
                              <StatusBadge status={r.status} />
                            </td>
                            <td className="px-3 py-2 text-zinc-300">{shortHash(r.output_hash, 10, 6)}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-zinc-400">
                              {formatBytes(r.output_size_bytes)} · {formatMs(r.execution_duration_ms)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right text-zinc-500">
                              {formatDateTime(r.submitted_at)}
                            </td>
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
    </div>
  );
};
