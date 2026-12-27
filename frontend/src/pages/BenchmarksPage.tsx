import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Play } from "lucide-react";
import type { BenchmarkRun } from "../types";
import { api } from "../lib/api";
import { MetricCard } from "../components/MetricCard";
import { formatMs } from "../lib/format";

const TOOLTIP_STYLE = {
  backgroundColor: "#141417",
  borderColor: "#2e2e33",
  borderRadius: 5,
  fontSize: 11,
  fontFamily: "JetBrains Mono",
  color: "#f4f4f5",
};

export const BenchmarksPage: React.FC = () => {
  const [runs, setRuns] = useState<BenchmarkRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api
      .benchmarks()
      .then((list) => {
        setRuns(list);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));

  useEffect(() => {
    load();
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, []);

  const triggerBenchmark = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.runBenchmark({ label: "50-Task Grayscale Throughput", total_tasks: 50, task_type: "grayscale" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const latest = runs[0];
  const chartData = runs
    .slice(0, 8)
    .reverse()
    .map((r) => ({
      name: `${r.total_tasks}t ${r.task_type.slice(0, 6)}`,
      throughput: r.throughput_tasks_per_sec,
      avgMs: r.avg_task_ms,
      p95Ms: r.p95_task_ms,
    }));

  const distData = latest?.metrics?.worker_distribution
    ? Object.entries(latest.metrics.worker_distribution).map(([name, tasks]) => ({ name, tasks }))
    : [];

  return (
    <div className="animate-view space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">
          Every completed job records real wall-clock throughput, p50/p95 task latency, and worker load balance.
        </p>
        <button
          onClick={triggerBenchmark}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-[5px] bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
        >
          <Play className="h-3 w-3 fill-current" />
          {busy ? "Running…" : "Run 50-task benchmark"}
        </button>
      </div>

      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Latest throughput"
          value={latest ? `${latest.throughput_tasks_per_sec} t/s` : "—"}
          sublabel={latest ? `${latest.total_tasks} tasks on ${latest.worker_count} workers` : "awaiting run"}
        />
        <MetricCard
          label="Avg task latency"
          value={latest ? formatMs(latest.avg_task_ms) : "—"}
          sublabel={latest ? `p50: ${formatMs(latest.p50_task_ms)}` : ""}
        />
        <MetricCard
          label="p95 tail latency"
          value={latest ? formatMs(latest.p95_task_ms) : "—"}
          sublabel={latest ? `wall clock: ${formatMs(latest.total_duration_ms)}` : ""}
          accent={latest ? "amber" : "default"}
        />
        <MetricCard
          label="Retries recovered"
          value={latest ? latest.retries_recovered : 0}
          sublabel={latest?.failure_injected ? "included fault injection" : "steady state"}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="panel p-4">
          <h3 className="mb-3 text-[12px] font-medium text-zinc-200">Throughput (tasks / sec)</h3>
          {chartData.length === 0 ? (
            <div className="flex h-64 items-center justify-center font-mono text-[11px] text-zinc-600">
              no benchmark runs recorded
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232327" vertical={false} />
                  <XAxis dataKey="name" stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <YAxis stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="throughput" fill="#e4e4e7" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="panel p-4">
          <h3 className="mb-3 text-[12px] font-medium text-zinc-200">Task latency (avg vs p95 ms)</h3>
          {chartData.length === 0 ? (
            <div className="flex h-64 items-center justify-center font-mono text-[11px] text-zinc-600">
              no benchmark runs recorded
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232327" vertical={false} />
                  <XAxis dataKey="name" stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <YAxis stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono" }} />
                  <Bar dataKey="avgMs" name="avg ms" fill="#10b981" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="p95Ms" name="p95 ms" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {distData.length > 0 && (
        <section className="panel p-4">
          <h3 className="mb-3 text-[12px] font-medium text-zinc-200">
            Latest job worker distribution ({latest?.label})
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#232327" vertical={false} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="tasks" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
};
