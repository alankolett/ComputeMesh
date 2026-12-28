import React, { useEffect, useState } from "react";
import { Download, Plus, StopCircle } from "lucide-react";
import type { BlockchainTx, FailureEvent, Job, TaskItem, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { CopyButton } from "../components/CopyButton";
import { formatDateTime, shortHash } from "../lib/format";

const TASK_TYPES = [
  { key: "edge_detect", label: "Edge Detection (3x3 Kernel)" },
  { key: "grayscale", label: "Grayscale (BT.601)" },
  { key: "gaussian_blur", label: "Gaussian Blur" },
  { key: "invert", label: "Color Invert" },
  { key: "sharpen", label: "Sharpen + Unsharp Mask" },
  { key: "threshold", label: "Binary Threshold" },
  { key: "emboss", label: "Emboss Relief" },
];

export const JobsPage: React.FC<{
  startCreating?: boolean;
  initialJobId?: string | null;
  onSelectTask: (taskId: string) => void;
  onRefreshGlobal: () => void;
}> = ({ startCreating = false, initialJobId, onSelectTask, onRefreshGlobal }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [filter, setFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(initialJobId || null);
  const [detail, setDetail] = useState<{
    job: Job;
    tasks: TaskItem[];
    failure_events: FailureEvent[];
    verifications: VerificationRecord[];
    blockchain_tx: BlockchainTx | null;
  } | null>(null);
  const [createOpen, setCreateOpen] = useState(startCreating);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [form, setForm] = useState({
    title: "Batch Edge Detection Run",
    task_type: "edge_detect",
    total_tasks: 25,
    chunk_size: 5,
    verification_sample_rate: 0.12,
  });
  const [error, setError] = useState<string | null>(null);

  const loadJobs = async () => {
    try {
      const list = await api.jobs(filter || undefined);
      setJobs(list);
      setError(null);
      setSelectedId(current => filter && !list.some(j => j.id === current)
        ? list[0]?.id ?? null : current ?? list[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    loadJobs();
    const t = window.setInterval(loadJobs, 2500);
    return () => window.clearInterval(t);
  }, [filter]);

  useEffect(() => {
    if (initialJobId) setSelectedId(initialJobId);
  }, [initialJobId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetail(null);
    const fetchDetail = () => {
      api
        .jobDetail(selectedId)
        .then(value => { if (active) setDetail(value); })
        .catch((err) => setError(err instanceof Error ? err.message : String(err)));
    };
    fetchDetail();
    const t = window.setInterval(fetchDetail, 2500);
    return () => { active = false; window.clearInterval(t); };
  }, [selectedId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    setError(null);
    try {
      const created = await api.createJob(form);
      setCreateOpen(false);
      setFilter("");
      setSelectedId(created.id);
      if (!filter) await loadJobs();
      onRefreshGlobal();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (jobId: string) => {
    if (cancelling) return;
    setCancelling(true);
    setError(null);
    try {
      await api.cancelJob(jobId);
      await loadJobs();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="animate-view space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {["", "queued", "running", "verifying", "completed", "cancelled"].map((st) => (
            <button
              key={st || "all"}
              onClick={() => setFilter(st)}
              className={`rounded-[4px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                filter === st
                  ? "border-zinc-400 bg-[#1a1a1f] text-zinc-100"
                  : "border-[#232327] bg-[#0f0f12] text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {st || "all"}
            </button>
          ))}
        </div>
        <button
          id="btn-new-job"
          onClick={() => { setSubmitError(""); setCreateOpen(true); }}
          className="inline-flex items-center gap-1.5 rounded-[5px] bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white"
        >
          <Plus className="h-3.5 w-3.5" />
          Submit Job
        </button>
      </div>

      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      {jobs.length === 0 ? (
        <EmptyState
          title="No jobs found"
          description="Submit a deterministic image-processing workload or launch the 100-task flagship demonstration."
          action={
            <button
              onClick={() => { setSubmitError(""); setCreateOpen(true); }}
              className="rounded-[5px] bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-white"
            >
              Submit First Job
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="panel overflow-hidden xl:col-span-5">
            <div className="max-h-[640px] divide-y divide-[#1b1b1f] overflow-y-auto">
              {jobs.map((j) => {
                const pct = Math.round((j.completed_tasks / Math.max(1, j.total_tasks)) * 100);
                const active = j.id === selectedId;
                return (
                  <button
                    key={j.id}
                    onClick={() => setSelectedId(j.id)}
                    className={`w-full p-4 text-left transition-colors ${
                      active ? "bg-[#19191e]" : "hover:bg-[#141417]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-zinc-100">{j.title}</span>
                      <StatusBadge status={j.status} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-zinc-500">
                      <span>{j.task_type}</span>
                      <span className="tabular-nums text-zinc-300">
                        {j.completed_tasks}/{j.total_tasks} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#232327]">
                      <div
                        className={`h-full ${j.status === "completed" ? "bg-emerald-500" : "bg-zinc-200"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panel p-5 xl:col-span-7">
            {!detail ? (
              <div className="py-16 text-center font-mono text-[11px] text-zinc-500">
                Select a job to inspect tasks and results.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#232327] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[15px] font-medium text-zinc-100">{detail.job.title}</h2>
                      <StatusBadge status={detail.job.status} />
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
                      {detail.job.id} · {formatDateTime(detail.job.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {["queued", "running"].includes(detail.job.status) && (
                      <button
                        disabled={cancelling}
                        onClick={() => handleCancel(detail.job.id)}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-red-900/70 bg-red-950/30 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/50 disabled:opacity-50"
                      >
                        <StopCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    )}
                    <a
                      href={api.reportUrl(detail.job.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-[4px] border border-[#2e2e33] bg-[#141417] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 hover:border-zinc-500"
                    >
                      <Download className="h-3.5 w-3.5" /> report.json
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4">
                  <div className="panel-elevated p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Completed</div>
                    <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                      {detail.job.completed_tasks}/{detail.job.total_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Retries</div>
                    <div className="mt-1 text-base font-medium text-amber-400 tabular-nums">
                      {detail.job.retried_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Verified</div>
                    <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                      {detail.job.verified_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Sim Credits</div>
                    <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                      {detail.job.simulated_credits}
                    </div>
                  </div>
                </div>

                {detail.job.final_output_hash && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-[#232327] bg-[#141417] px-3 py-2 font-mono text-[11px]">
                    <div className="min-w-0 break-all">
                      <span className="text-zinc-500">final hash: </span>
                      <span className="text-zinc-200">{detail.job.final_output_hash}</span>
                    </div>
                    <CopyButton value={detail.job.final_output_hash} />
                  </div>
                )}

                {detail.blockchain_tx && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-emerald-900/60 bg-emerald-950/20 px-3 py-2 font-mono text-[11px] text-emerald-300">
                    <span>
                      on-chain confirmed · block #{detail.blockchain_tx.block_number} · tx{" "}
                      {shortHash(detail.blockchain_tx.tx_hash, 12, 8)}
                    </span>
                    <CopyButton value={detail.blockchain_tx.tx_hash} />
                  </div>
                )}

                <div>
                  <h3 className="mb-2 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    Task chunk grid ({detail.tasks.length} tasks — click to inspect)
                  </h3>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {detail.tasks.map((t) => {
                      const cls =
                        t.status === "completed"
                          ? t.verification_status === "verified" || t.verification_status === "reverified"
                            ? "border-emerald-800/80 bg-emerald-950/40 text-emerald-300"
                            : "border-[#2e2e33] bg-[#141417] text-zinc-200"
                          : t.status === "running"
                            ? "border-zinc-400 bg-zinc-800 text-zinc-100"
                            : t.status === "failed"
                              ? "border-red-900/80 bg-red-950/40 text-red-300"
                              : t.attempt_count > 0
                                ? "border-amber-900/80 bg-amber-950/40 text-amber-300"
                                : "border-[#232327] bg-[#0c0c0f] text-zinc-500";
                      return (
                        <button
                          key={t.id}
                          onClick={() => onSelectTask(t.id)}
                          title={`Task #${t.task_index} · ${t.status} · attempts=${t.attempt_count}`}
                          className={`rounded-[4px] border py-1.5 font-mono text-[10px] font-medium tabular-nums transition-colors hover:border-zinc-400 ${cls}`}
                        >
                          {t.task_index}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} title="New job" onClose={() => !submitting && setCreateOpen(false)}>
        {submitError && <p role="alert" className="mb-3 text-sm text-red-300">{submitError}</p>}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-zinc-300">Job Title</label>
            <input
              type="text"
              minLength={2} maxLength={160} required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-[5px] border border-[#2e2e33] bg-[#09090b] px-3 py-2 text-zinc-100 focus:border-zinc-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-zinc-300">Approved Task Type</label>
            <select
              value={form.task_type}
              onChange={(e) => setForm({ ...form, task_type: e.target.value })}
              className="w-full rounded-[5px] border border-[#2e2e33] bg-[#09090b] px-3 py-2 text-zinc-100 focus:border-zinc-400 focus:outline-none"
            >
              {TASK_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">
              Only deterministic allowlisted image-processing kernels are accepted.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium text-zinc-300">Total Tasks</label>
              <input
                type="number"
                min={1}
                max={500}
                value={form.total_tasks}
                onChange={(e) => setForm({ ...form, total_tasks: Number(e.target.value) })}
                className="w-full rounded-[5px] border border-[#2e2e33] bg-[#09090b] px-3 py-2 font-mono text-zinc-100 focus:border-zinc-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-300">Chunk Size</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.chunk_size}
                onChange={(e) => setForm({ ...form, chunk_size: Number(e.target.value) })}
                className="w-full rounded-[5px] border border-[#2e2e33] bg-[#09090b] px-3 py-2 font-mono text-zinc-100 focus:border-zinc-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-300">Verify Rate</label>
              <input
                type="number"
                step={0.01}
                min={0}
                max={1}
                value={form.verification_sample_rate}
                onChange={(e) => setForm({ ...form, verification_sample_rate: Number(e.target.value) })}
                className="w-full rounded-[5px] border border-[#2e2e33] bg-[#09090b] px-3 py-2 font-mono text-zinc-100 focus:border-zinc-400 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting} onClick={() => setCreateOpen(false)}
              className="rounded-[5px] border border-[#2e2e33] px-4 py-2 text-zinc-300 hover:bg-[#1a1a1f]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-[5px] bg-zinc-100 px-4 py-2 font-medium text-zinc-950 hover:bg-white disabled:opacity-50"
            >
              {submitting ? "Enqueueing…" : "Enqueue Job"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
