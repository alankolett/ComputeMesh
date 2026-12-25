import React, { useEffect, useState } from "react";
import { Download, Plus, StopCircle } from "lucide-react";
import type { BlockchainTx, FailureEvent, Job, TaskItem, VerificationRecord } from "../types";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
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
  initialJobId?: string | null;
  onSelectTask: (taskId: string) => void;
  onRefreshGlobal: () => void;
}> = ({ initialJobId, onSelectTask, onRefreshGlobal }) => {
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
  const [createOpen, setCreateOpen] = useState(false);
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
      if (!selectedId && list.length > 0) setSelectedId(list[0].id);
    } catch (err) {
      setError(String(err));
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
    const fetchDetail = () => {
      api.jobDetail(selectedId).then(setDetail).catch(() => {});
    };
    fetchDetail();
    const t = window.setInterval(fetchDetail, 2500);
    return () => window.clearInterval(t);
  }, [selectedId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createJob(form);
      setCreateOpen(false);
      setSelectedId(created.id);
      await loadJobs();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancel = async (jobId: string) => {
    await api.cancelJob(jobId);
    loadJobs();
    onRefreshGlobal();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {["", "queued", "running", "verifying", "completed", "cancelled"].map((st) => (
            <button
              key={st || "all"}
              onClick={() => setFilter(st)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                filter === st
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  : "border-borderc bg-surface text-slate-400 hover:text-slate-200"
              }`}
            >
              {st || "All"}
            </button>
          ))}
        </div>
        <button
          id="btn-new-job"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          <Plus className="h-3.5 w-3.5" />
          Submit Job
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {jobs.length === 0 ? (
        <EmptyState
          title="No jobs found"
          description="Submit a deterministic image-processing workload or launch the 100-task flagship demonstration."
          action={
            <button
              onClick={() => setCreateOpen(true)}
              className="rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Submit First Job
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="panel overflow-hidden xl:col-span-5">
            <div className="max-h-[640px] divide-y divide-borderc/60 overflow-y-auto">
              {jobs.map((j) => {
                const pct = Math.round((j.completed_tasks / Math.max(1, j.total_tasks)) * 100);
                const active = j.id === selectedId;
                return (
                  <button
                    key={j.id}
                    onClick={() => setSelectedId(j.id)}
                    className={`w-full p-4 text-left transition-colors ${
                      active ? "bg-elevated" : "hover:bg-elevated/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-slate-100">{j.title}</span>
                      <StatusBadge status={j.status} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-400">
                      <span>{j.task_type}</span>
                      <span className="tabular-nums">
                        {j.completed_tasks}/{j.total_tasks} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#090c10]">
                      <div
                        className={`h-full ${j.status === "completed" ? "bg-emerald-500" : "bg-sky-500"}`}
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
              <div className="py-16 text-center text-xs text-slate-500">Select a job to inspect tasks and results.</div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borderc pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-100">{detail.job.title}</h2>
                      <StatusBadge status={detail.job.status} />
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500">
                      {detail.job.id} · {formatDateTime(detail.job.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {["queued", "running"].includes(detail.job.status) && (
                      <button
                        onClick={() => handleCancel(detail.job.id)}
                        className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/20"
                      >
                        <StopCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    )}
                    <a
                      href={api.reportUrl(detail.job.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-borderc bg-elevated px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-borderStrong"
                    >
                      <Download className="h-3.5 w-3.5" /> Export Report
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 font-mono text-xs">
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Completed</div>
                    <div className="mt-1 text-base font-semibold text-emerald-400 tabular-nums">
                      {detail.job.completed_tasks}/{detail.job.total_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Retries</div>
                    <div className="mt-1 text-base font-semibold text-amber-400 tabular-nums">
                      {detail.job.retried_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Verified</div>
                    <div className="mt-1 text-base font-semibold text-sky-400 tabular-nums">
                      {detail.job.verified_tasks}
                    </div>
                  </div>
                  <div className="panel-elevated p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Sim Credits</div>
                    <div className="mt-1 text-base font-semibold text-slate-100 tabular-nums">
                      {detail.job.simulated_credits}
                    </div>
                  </div>
                </div>

                {detail.job.final_output_hash && (
                  <div className="rounded border border-borderc bg-[#0b0f15] px-3 py-2 font-mono text-[11px]">
                    <span className="text-slate-500">FINAL OUTPUT HASH: </span>
                    <span className="break-all text-emerald-400">{detail.job.final_output_hash}</span>
                  </div>
                )}

                {detail.blockchain_tx && (
                  <div className="rounded border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 font-mono text-[11px] text-emerald-300">
                    ON-CHAIN CONFIRMED · block #{detail.blockchain_tx.block_number} · tx{" "}
                    {shortHash(detail.blockchain_tx.tx_hash, 12, 8)}
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Task Chunk Grid ({detail.tasks.length} tasks — click to inspect)
                  </h3>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {detail.tasks.map((t) => {
                      const cls =
                        t.status === "completed"
                          ? t.verification_status === "verified" || t.verification_status === "reverified"
                            ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : t.status === "running"
                            ? "border-sky-500/50 bg-sky-500/20 text-sky-300"
                            : t.status === "failed"
                              ? "border-rose-500/50 bg-rose-500/20 text-rose-300"
                              : t.attempt_count > 0
                                ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                                : "border-borderc bg-[#0b0f15] text-slate-500";
                      return (
                        <button
                          key={t.id}
                          onClick={() => onSelectTask(t.id)}
                          title={`Task #${t.task_index} · ${t.status} · attempts=${t.attempt_count}`}
                          className={`rounded border py-1.5 font-mono text-[10px] font-medium tabular-nums transition-transform hover:scale-105 ${cls}`}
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

      <Modal open={createOpen} title="Submit Approved Compute Job" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-300">Job Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-md border border-borderc bg-[#0b0f15] px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-300">Approved Task Type</label>
            <select
              value={form.task_type}
              onChange={(e) => setForm({ ...form, task_type: e.target.value })}
              className="w-full rounded-md border border-borderc bg-[#0b0f15] px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {TASK_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Security policy: only deterministic allowlisted image-processing kernels are accepted.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Total Tasks</label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.total_tasks}
                onChange={(e) => setForm({ ...form, total_tasks: Number(e.target.value) })}
                className="w-full rounded-md border border-borderc bg-[#0b0f15] px-3 py-2 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Chunk Size</label>
              <input
                type="number"
                min={1}
                max={50}
                value={form.chunk_size}
                onChange={(e) => setForm({ ...form, chunk_size: Number(e.target.value) })}
                className="w-full rounded-md border border-borderc bg-[#0b0f15] px-3 py-2 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Verify Rate</label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={form.verification_sample_rate}
                onChange={(e) => setForm({ ...form, verification_sample_rate: Number(e.target.value) })}
                className="w-full rounded-md border border-borderc bg-[#0b0f15] px-3 py-2 font-mono text-slate-100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-md border border-borderc px-4 py-2 text-slate-300 hover:bg-elevated"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400"
            >
              Enqueue Job
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
