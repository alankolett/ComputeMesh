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

export const BenchmarksPage: React.FC = () => {
  const [runs, setRuns] = useState<BenchmarkRun[]>([]);
  const [busy, setBusy] = useState(false);

  const load = () => api.benchmarks().then(setRuns).catch(() => {});

  useEffect(() => {
    load();
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, []);

  const triggerBenchmark = async () => {
    setBusy(true);
    try {
      await api.runBenchmark({ label: "50-Task Grayscale Throughput", total_tasks: 50, task_type: "grayscale" });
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          Every completed job automatically records real wall-clock throughput, p50/p95 task latency, and worker load
          balance. No synthetic data.
        </p>
        <button
          onClick={triggerBenchmark}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" /> Run 50-Task Benchmark
        </button>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Latest Throughput"
          value={latest ? `${latest.throughput_tasks_per_sec} t/s` : "—"}
          sublabel={latest ? `${latest.total_tasks} tasks on ${latest.worker_count} workers` : "awaiting run"}
          accent="sky"
        />
        <MetricCard
          label="Avg Task Latency"
          value={latest ? formatMs(latest.avg_task_ms) : "—"}
          sublabel={latest ? `p50: ${formatMs(latest.p50_task_ms)}` : ""}
          accent="emerald"
        />
        <MetricCard
          label="p95 Tail Latency"
          value={latest ? formatMs(latest.p95_task_ms) : "—"}
          sublabel={latest ? `wall clock: ${formatMs(latest.total_duration_ms)}` : ""}
          accent="amber"
        />
        <MetricCard
          label="Retries Recovered"
          value={latest ? latest.retries_recovered : 0}
          sublabel={latest?.failure_injected ? "included fault injection" : "steady state"}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="panel p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Throughput (tasks / sec)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip contentStyle={{ backgroundColor: "#0f141b", borderColor: "#263244", borderRadius: 6 }} />
                <Bar dataKey="throughput" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Task Latency (avg vs p95 ms)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip contentStyle={{ backgroundColor: "#0f141b", borderColor: "#263244", borderRadius: 6 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="avgMs" name="Avg ms" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="p95Ms" name="p95 ms" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {distData.length > 0 && (
        <section className="panel p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">
            Latest Job Worker Distribution ({latest?.label})
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip contentStyle={{ backgroundColor: "#0f141b", borderColor: "#263244", borderRadius: 6 }} />
                <Bar dataKey="tasks" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
};
