import React from "react";
import {
  Activity,
  Blocks,
  CheckCircle2,
  Cpu,
  Download,
  Play,
  RotateCcw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type { DashboardOverview, Job, LiveEvent, PageKey } from "../types";
import { MetricCard } from "../components/MetricCard";
import { StatusBadge } from "../components/StatusBadge";
import { TopologyCanvas } from "../components/TopologyCanvas";
import { EventFeed } from "../components/EventFeed";
import { api } from "../lib/api";
import { formatMs, shortHash, timeAgo } from "../lib/format";

export const OverviewPage: React.FC<{
  data: DashboardOverview | null;
  events: LiveEvent[];
  latestDemo: Job | null;
  onNavigate: (page: PageKey, jobId?: string) => void;
  onRunDemo: () => void;
  demoRunning: boolean;
}> = ({ data, events, latestDemo, onNavigate, onRunDemo, demoRunning }) => {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="panel h-24 animate-pulse bg-surface" />
          ))}
        </div>
        <div className="panel h-72 animate-pulse bg-surface" />
      </div>
    );
  }

  const m = data.metrics;
  const demoProgress = latestDemo ? Math.round((latestDemo.completed_tasks / Math.max(1, latestDemo.total_tasks)) * 100) : 0;
  const demoState = (latestDemo?.demo_state || {}) as Record<string, unknown>;
  const demoSteps = [
    { label: "Enqueue 100", done: Boolean(latestDemo) },
    { label: "Distribute Tasks", done: Boolean(latestDemo && latestDemo.completed_tasks > 0) },
    { label: "Disconnect Node", done: Boolean(demoState.disconnect_triggered) },
    { label: "Recover Tasks", done: Boolean(latestDemo && latestDemo.retried_tasks > 0) },
    { label: "Dual Verify", done: Boolean(latestDemo && latestDemo.verified_tasks > 0) },
    { label: "On-Chain Record", done: Boolean(demoState.blockchain_tx_hash || (latestDemo && latestDemo.status === "completed")) },
  ];

  return (
    <div className="space-y-5">
      {/* Flagship Demo Runner Panel */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="font-mono text-[11px] font-medium uppercase tracking-wider text-sky-400">
              Flagship Demonstration
            </div>
            <h2 className="mt-1 text-base font-semibold text-slate-100">
              100-Task Fault-Tolerant Pipeline with Live Worker Disconnect
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Runs real deterministic image-processing tasks across five Docker workers, pauses{" "}
              <span className="font-mono text-slate-200">worker-3</span> mid-flight, waits for missed heartbeats,
              reassigns unfinished tasks, independently compares SHA-256 hashes, and writes the final job hash to{" "}
              <span className="font-mono text-slate-200">ComputeMeshRegistry</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {latestDemo && (
              <a
                href={api.reportUrl(latestDemo.id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-borderc bg-elevated px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-borderStrong"
              >
                <Download className="h-3.5 w-3.5" />
                Report JSON
              </a>
            )}
            <button
              id="btn-launch-flagship-demo"
              onClick={onRunDemo}
              disabled={demoRunning}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {demoRunning ? "Executing Demo…" : "Launch Flagship Demo"}
            </button>
          </div>
        </div>

        {latestDemo && (
          <div className="mt-4 rounded-md border border-borderc bg-[#0b0f15] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <StatusBadge status={latestDemo.status} />
                <button
                  onClick={() => onNavigate("jobs", latestDemo.id)}
                  className="font-medium text-slate-200 hover:text-sky-400"
                >
                  {latestDemo.title}
                </button>
              </div>
              <div className="flex items-center gap-4 font-mono text-[11px] text-slate-400 tabular-nums">
                <span>
                  {latestDemo.completed_tasks}/{latestDemo.total_tasks} tasks ({demoProgress}%)
                </span>
                <span className="text-amber-400">{latestDemo.retried_tasks} recovered</span>
                <span className="text-emerald-400">{latestDemo.verified_tasks} verified</span>
                <span>{latestDemo.simulated_credits} sim credits</span>
              </div>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-elevated">
              <div
                className={`h-full transition-all duration-300 ${
                  latestDemo.status === "completed" ? "bg-emerald-500" : "bg-sky-500"
                }`}
                style={{ width: `${demoProgress}%` }}
              />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {demoSteps.map((step, idx) => (
                <div
                  key={step.label}
                  className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
                    step.done
                      ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300"
                      : "border-borderc bg-surface text-slate-500"
                  }`}
                >
                  <span className="font-mono text-[10px]">{idx + 1}.</span>
                  <span className="truncate">{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Workers Online"
          value={`${m.online_workers}/${m.total_workers}`}
          sublabel={`${m.offline_workers} offline · ${m.degraded_workers} degraded`}
          accent={m.offline_workers > 0 ? "amber" : "emerald"}
          icon={<Cpu className="h-4 w-4" />}
        />
        <MetricCard
          label="Tasks Completed"
          value={m.completed_tasks}
          sublabel={`${m.running_tasks} running · ${m.queued_tasks} queued · avg ${formatMs(m.avg_task_ms)}`}
          accent="sky"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Recovered & Verified"
          value={`${m.retried_tasks} / ${m.verified_count}`}
          sublabel={`${m.mismatch_count} mismatches · ${m.duplicate_rejected} dupes blocked`}
          accent={m.mismatch_count > 0 ? "amber" : "emerald"}
          icon={<RotateCcw className="h-4 w-4" />}
        />
        <MetricCard
          label="On-Chain Records"
          value={m.on_chain_records}
          sublabel={`${m.simulated_credits.toLocaleString()} simulated credits`}
          accent="emerald"
          icon={<Blocks className="h-4 w-4" />}
        />
      </section>

      {/* Live Topology + Real-Time Event Feed */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel p-4 xl:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-100">Live Cluster Routing</h3>
            </div>
            <button
              onClick={() => onNavigate("topology")}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Open topology →
            </button>
          </div>
          <TopologyCanvas
            workers={data.workers}
            events={events}
            queueDepth={Number(data.queue.queued_count || 0)}
            blockchainConnected={Boolean(data.blockchain.connected)}
            height={285}
          />
        </div>

        <div className="panel flex flex-col p-4 xl:col-span-5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-100">Real-Time Event Stream</h3>
            </div>
            <span className="font-mono text-[10px] uppercase text-slate-500">WebSocket</span>
          </div>
          <div className="max-h-[285px] flex-1 overflow-y-auto pr-1">
            <EventFeed
              events={
                events.some((e) => e.type !== "worker_heartbeat")
                  ? events
                  : data.recent_events
              }
              maxItems={16}
              compact
            />
          </div>
        </div>
      </section>

      {/* Recent Jobs + Runtime Adapters */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel overflow-hidden xl:col-span-8">
          <div className="flex items-center justify-between border-b border-borderc px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-100">Recent Jobs</h3>
            <button onClick={() => onNavigate("jobs")} className="text-xs font-medium text-sky-400 hover:text-sky-300">
              View all →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Job</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Progress</th>
                  <th className="px-4 py-2.5">Hash</th>
                  <th className="px-4 py-2.5 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc/60">
                {data.recent_jobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No jobs submitted yet. Launch the 100-task flagship demo to watch the cluster in action.
                    </td>
                  </tr>
                ) : (
                  data.recent_jobs.map((job) => (
                    <tr
                      key={job.id}
                      onClick={() => onNavigate("jobs", job.id)}
                      className="cursor-pointer transition-colors hover:bg-elevated/60"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-200">{job.title}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">{job.task_type}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={job.status} />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300 tabular-nums">
                        {job.completed_tasks}/{job.total_tasks}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {shortHash(job.final_output_hash, 8, 4)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-500">{timeAgo(job.created_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel space-y-3 p-4 xl:col-span-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">Infrastructure Adapters</h3>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="panel-elevated flex items-center justify-between p-3">
              <div>
                <div className="font-medium text-slate-200">Queue Broker</div>
                <div className="font-mono text-[11px] text-slate-400">
                  {String(data.queue.backend || "redis+rq")} · queued: {String(data.queue.queued_count ?? 0)}
                </div>
              </div>
              <StatusBadge status={data.queue.connected ? "online" : "offline"} />
            </div>
            <div className="panel-elevated flex items-center justify-between p-3">
              <div>
                <div className="font-medium text-slate-200">Smart Contract</div>
                <div className="font-mono text-[11px] text-slate-400">
                  {data.blockchain.contract_address
                    ? shortHash(String(data.blockchain.contract_address), 8, 6)
                    : "Hardhat Local"}
                </div>
              </div>
              <StatusBadge status={data.blockchain.connected ? "online" : "offline"} />
            </div>
            <div className="panel-elevated flex items-center justify-between p-3">
              <div>
                <div className="font-medium text-slate-200">AWS Lambda Burst</div>
                <div className="font-mono text-[11px] text-slate-400">
                  {data.aws_lambda.configured ? String(data.aws_lambda.function_name) : "Optional / Disabled"}
                </div>
              </div>
              <StatusBadge
                status={data.aws_lambda.configured ? "online" : "queued"}
                label={data.aws_lambda.configured ? "ACTIVE" : "LOCAL"}
              />
            </div>
          </div>
          <div className="rounded border border-borderc bg-[#0b0f15] px-3 py-2 text-[11px] text-slate-400">
            Credits tracked in ComputeMesh are strictly <strong className="text-slate-200">simulated integer units</strong>{" "}
            for prototype accounting — never real cryptocurrency or payments.
          </div>
        </div>
      </section>
    </div>
  );
};
