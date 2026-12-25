import React from "react";
import { Play, RefreshCw } from "lucide-react";
import type { PageKey } from "../types";

const PAGE_TITLES: Record<PageKey, { title: string; subtitle: string }> = {
  overview: {
    title: "Cluster Overview",
    subtitle: "Real-time distributed compute telemetry, queue depth, and flagship fault-recovery runner",
  },
  topology: {
    title: "Live Worker Topology",
    subtitle: "Interactive mesh routing across Docker worker containers with live CPU, memory, and heartbeats",
  },
  jobs: {
    title: "Job Explorer",
    subtitle: "Submit approved deterministic workloads, inspect chunk progress, cancel runs, or download reports",
  },
  tasks: {
    title: "Task Execution Details",
    subtitle: "Per-task canonical SHA-256 outputs, visual previews, attempt history, and replay rejections",
  },
  failures: {
    title: "Failure Simulation Laboratory",
    subtitle: "Trigger controlled worker disconnects and observe automatic heartbeat detection and task requeue",
  },
  verification: {
    title: "Result Verification Centre",
    subtitle: "Independent dual-worker execution with SHA-256 comparison, tamper detection, and re-verification",
  },
  blockchain: {
    title: "Blockchain Audit Ledger",
    subtitle: "ComputeMeshRegistry smart contract on Hardhat — strict on-chain vs off-chain separation",
  },
  benchmarks: {
    title: "Performance Benchmarks",
    subtitle: "Measured cluster throughput, p50/p95 latency, and worker load distribution from real jobs",
  },
};

export const TopBar: React.FC<{
  page: PageKey;
  onRefresh: () => void;
  onRunDemo: () => void;
  demoRunning: boolean;
}> = ({ page, onRefresh, onRunDemo, demoRunning }) => {
  const info = PAGE_TITLES[page];
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-borderc bg-[#0b0f15]/90 px-6 py-3.5 backdrop-blur">
      <div>
        <h1 className="text-base font-semibold tracking-tight text-slate-100">{info.title}</h1>
        <p className="text-xs text-slate-400">{info.subtitle}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          id="btn-refresh"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-borderc bg-surface px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-borderStrong hover:text-slate-100"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
        <button
          id="btn-run-demo-top"
          onClick={onRunDemo}
          disabled={demoRunning}
          className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {demoRunning ? "Demo Running…" : "Run 100-Task Demo"}
        </button>
      </div>
    </header>
  );
};
