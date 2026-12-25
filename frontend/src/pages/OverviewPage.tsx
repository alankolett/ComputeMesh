import React from "react";
import { ArrowUpRight, Download } from "lucide-react";
import type { DashboardOverview, Job, LiveEvent, PageKey } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { TopologyCanvas } from "../components/TopologyCanvas";
import { EventFeed } from "../components/EventFeed";
import { CopyButton } from "../components/CopyButton";
import { api } from "../lib/api";
import { formatMs, shortHash, timeAgo } from "../lib/format";

export const OverviewPage: React.FC<{
  data: DashboardOverview | null;
  events: LiveEvent[];
  latestDemo: Job | null;
  onNavigate: (page: PageKey, jobId?: string) => void;
  onRunDemo: () => void;
  demoRunning: boolean;
}> = ({ data, events, latestDemo, onNavigate }) => {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="panel h-20 animate-pulse" />
        <div className="panel h-72 animate-pulse" />
      </div>
    );
  }

  const m = data.metrics;
  const demoPct = latestDemo
    ? Math.round((latestDemo.completed_tasks / Math.max(1, latestDemo.total_tasks)) * 100)
    : 0;
  const feedEvents = events.some((e) => e.type !== "worker_heartbeat") ? events : data.recent_events;
  const totalWorkerDone = data.workers.reduce((sum, w) => sum + w.completed_tasks, 0);

  return (
    <div className="animate-view space-y-5">
      {/* Flat shared-grid metric strip (Vercel / Stripe style — zero nested card soup) */}
      <section className="panel grid grid-cols-2 divide-y divide-[#232327] md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium text-zinc-500">Workers</div>
          <div className="kpi-value mt-1.5 text-2xl font-medium text-zinc-100">
            {m.online_workers}
            <span className="text-zinc-600">/{m.total_workers}</span>
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
            {m.offline_workers} offline · {m.degraded_workers} degraded
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium text-zinc-500">Tasks executed</div>
          <div className="kpi-value mt-1.5 text-2xl font-medium text-zinc-100">{m.completed_tasks}</div>
          <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
            avg {formatMs(m.avg_task_ms)} · {m.queued_tasks} queued
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium text-zinc-500">Recovered / verified</div>
          <div className="kpi-value mt-1.5 text-2xl font-medium text-zinc-100">
            {m.retried_tasks}
            <span className="text-zinc-600"> / </span>
            {m.verified_count}
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
            {m.mismatch_count} mismatch · {m.duplicate_rejected} dupes blocked
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium text-zinc-500">On-chain proofs</div>
          <div className="kpi-value mt-1.5 text-2xl font-medium text-zinc-100">{m.on_chain_records}</div>
          <div className="mt-1 font-mono text-[10.5px] text-zinc-500">
            {m.simulated_credits.toLocaleString()} simulated cr
          </div>
        </div>
      </section>

      {/* Slim one-line latest demo run bar (no bloated marketing hero card) */}
      {latestDemo && (
        <section className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <StatusBadge status={latestDemo.status} />
            <button
              onClick={() => onNavigate("jobs", latestDemo.id)}
              className="truncate font-medium text-zinc-100 hover:underline"
            >
              {latestDemo.title}
            </button>
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              {latestDemo.completed_tasks}/{latestDemo.total_tasks} ({demoPct}%) · {latestDemo.retried_tasks} recovered ·{" "}
              {latestDemo.verified_tasks} verified
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden h-1 w-28 overflow-hidden rounded-full bg-[#232327] sm:block">
              <div
                className={`h-full ${latestDemo.status === "completed" ? "bg-emerald-500" : "bg-zinc-200"}`}
                style={{ width: `${demoPct}%` }}
              />
            </div>
            <a
              href={api.reportUrl(latestDemo.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-zinc-100"
            >
              <Download className="h-3 w-3" /> report.json
            </a>
          </div>
        </section>
      )}

      {/* Main split: Schematic Topology + flat stdout log stream */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel flex flex-col xl:col-span-8">
          <div className="flex items-center justify-between border-b border-[#232327] px-4 py-2.5">
            <span className="text-[12px] font-medium text-zinc-200">Topology</span>
            <button
              onClick={() => onNavigate("topology")}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-200"
            >
              inspect <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="p-3">
            <TopologyCanvas
              workers={data.workers}
              events={events}
              queueDepth={Number(data.queue.queued_count || 0)}
              blockchainConnected={Boolean(data.blockchain.connected)}
              height={260}
              onWorkerClick={() => onNavigate("topology")}
            />
          </div>
          {totalWorkerDone > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#232327] px-4 py-2 font-mono text-[10.5px] text-zinc-500">
              <span>distribution ({totalWorkerDone} total)</span>
              <div className="flex flex-wrap gap-3">
                {data.workers.map((w) => (
                  <span key={w.id} className="tabular-nums">
                    <span className="text-zinc-400">{w.name}</span>{" "}
                    <span className="text-zinc-200">{w.completed_tasks}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="panel flex flex-col xl:col-span-4">
          <div className="flex items-center justify-between border-b border-[#232327] px-4 py-2.5">
            <span className="text-[12px] font-medium text-zinc-200">Events</span>
            <span className="font-mono text-[10px] text-zinc-500">ws</span>
          </div>
          <div className="max-h-[296px] flex-1 overflow-y-auto px-4 py-1.5">
            <EventFeed events={feedEvents} maxItems={14} />
          </div>
        </div>
      </section>

      {/* Workloads table + terse infrastructure status list */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel overflow-hidden xl:col-span-9">
          <div className="flex items-center justify-between border-b border-[#232327] px-4 py-2.5">
            <span className="text-[12px] font-medium text-zinc-200">Recent jobs</span>
            <button
              onClick={() => onNavigate("jobs")}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-200"
            >
              all jobs <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232327] font-mono text-[10px] uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Kernel</th>
                  <th className="px-4 py-2 font-medium">State</th>
                  <th className="px-4 py-2 font-medium">Tasks</th>
                  <th className="px-4 py-2 font-medium">Output hash</th>
                  <th className="px-4 py-2 text-right font-medium">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b1b1f]">
                {data.recent_jobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center font-mono text-[11px] text-zinc-600">
                      no jobs submitted
                    </td>
                  </tr>
                ) : (
                  data.recent_jobs.map((job) => (
                    <tr
                      key={job.id}
                      onClick={() => onNavigate("jobs", job.id)}
                      className="cursor-pointer transition-colors hover:bg-[#16161a]"
                    >
                      <td className="max-w-[230px] truncate px-4 py-2.5 font-medium text-zinc-200">
                        {job.title}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        {job.task_type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatusBadge status={job.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-zinc-300">
                        {job.completed_tasks}/{job.total_tasks}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          {shortHash(job.final_output_hash, 6, 4)}
                          {job.final_output_hash && <CopyButton value={job.final_output_hash} />}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-zinc-500">
                        {timeAgo(job.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel xl:col-span-3">
          <div className="border-b border-[#232327] px-4 py-2.5 text-[12px] font-medium text-zinc-200">
            Subsystems
          </div>
          <div className="divide-y divide-[#1b1b1f] text-xs">
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="font-mono text-[11px] text-zinc-400">redis + rq</span>
              <StatusBadge status={data.queue.connected ? "online" : "offline"} />
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="font-mono text-[11px] text-zinc-400">hardhat</span>
              <StatusBadge status={data.blockchain.connected ? "online" : "offline"} />
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="font-mono text-[11px] text-zinc-400">aws lambda</span>
              <StatusBadge
                status={data.aws_lambda.configured ? "online" : "queued"}
                label={data.aws_lambda.configured ? "enabled" : "disabled"}
              />
            </div>
            <div className="px-4 py-2.5 font-mono text-[10px] leading-relaxed text-zinc-500">
              contract{" "}
              <span className="text-zinc-300">
                {data.blockchain.contract_address
                  ? shortHash(String(data.blockchain.contract_address), 6, 4)
                  : "—"}
              </span>
              <br />
              credits are simulated units.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
