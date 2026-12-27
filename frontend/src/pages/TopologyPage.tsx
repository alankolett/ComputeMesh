import React, { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cpu, Power, PowerOff, Server, X } from "lucide-react";
import type { LiveEvent, Worker } from "../types";
import { TopologyCanvas } from "../components/TopologyCanvas";
import { StatusBadge } from "../components/StatusBadge";
import { api } from "../lib/api";
import { formatDateTime, timeAgo } from "../lib/format";

export const TopologyPage: React.FC<{
  workers: Worker[];
  events: LiveEvent[];
  queueDepth: number;
  blockchainConnected: boolean;
  onRefresh: () => void;
}> = ({ workers, events, queueDepth, blockchainConnected, onRefresh }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selected = workers.find((w) => w.id === selectedId) || null;

  const chartData = workers.map((w) => ({
    name: w.name,
    completed: w.completed_tasks,
    cpu: w.cpu_percent,
    memory: Math.round(w.memory_mb),
  }));

  const handleToggle = async (worker: Worker) => {
    setBusyId(worker.id);
    setError(null);
    try {
      if (worker.status === "offline" || worker.simulated_disconnect) {
        await api.reconnectWorker(worker.id);
      } else {
        await api.disconnectWorker(worker.id, 30, "Manual toggle from Live Topology");
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="animate-view space-y-5">
      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className={`panel p-4 ${selected ? "xl:col-span-8" : "xl:col-span-12"}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#232327] pb-3">
            <div>
              <h2 className="text-[13px] font-medium text-zinc-100">Interactive Mesh Service Map</h2>
              <p className="text-xs text-zinc-500">
                Select any worker node to inspect telemetry and simulate disconnect/reconnect.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> online
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-200" /> active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> degraded
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> offline
              </span>
            </div>
          </div>
          <TopologyCanvas
            workers={workers}
            events={events}
            queueDepth={queueDepth}
            blockchainConnected={blockchainConnected}
            height={360}
            selectedWorkerId={selectedId}
            onWorkerClick={(w) => setSelectedId(w.id === selectedId ? null : w.id)}
          />
        </div>

        {selected && (
          <aside className="panel animate-drawer flex flex-col justify-between p-4 xl:col-span-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-[#232327] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-[5px] border border-[#2e2e33] bg-[#141417] text-zinc-300">
                    <Server className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-mono text-[13px] font-medium text-zinc-100">{selected.name}</div>
                    <div className="font-mono text-[10px] text-zinc-500">{selected.hostname}</div>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedId(null)}
                  className="rounded p-1 text-zinc-500 hover:bg-[#1a1a1f] hover:text-zinc-200"
                  aria-label="Close inspector"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-500">Health</span>
                <StatusBadge status={selected.status} />
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-zinc-500">CPU</div>
                  <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                    {selected.cpu_percent.toFixed(1)}%
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Memory RSS</div>
                  <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                    {selected.memory_mb.toFixed(0)} MB
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Active Slots</div>
                  <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                    {selected.active_tasks}/{selected.concurrency}
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Completed</div>
                  <div className="mt-1 text-base font-medium text-zinc-100 tabular-nums">
                    {selected.completed_tasks}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between text-zinc-500">
                  <span>Last heartbeat</span>
                  <span className="text-zinc-200">{timeAgo(selected.last_heartbeat_at)}</span>
                </div>
                <div className="flex justify-between text-zinc-500">
                  <span>Registered</span>
                  <span className="text-zinc-300">{formatDateTime(selected.registered_at)}</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase text-zinc-500">
                  <Cpu className="h-3 w-3" /> Allowlisted kernels
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.supported_tasks.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-[#27272a] bg-[#141417] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button
              disabled={busyId === selected.id}
              onClick={() => handleToggle(selected)}
              className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-[5px] border py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                selected.status === "offline" || selected.simulated_disconnect
                  ? "border-emerald-900/70 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/50"
                  : "border-red-900/70 bg-red-950/30 text-red-300 hover:bg-red-950/50"
              }`}
            >
              {selected.status === "offline" || selected.simulated_disconnect ? (
                <>
                  <Power className="h-3.5 w-3.5" /> Reconnect node
                </>
              ) : (
                <>
                  <PowerOff className="h-3.5 w-3.5" /> Simulate disconnect (30s)
                </>
              )}
            </button>
          </aside>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel p-4 xl:col-span-5">
          <h3 className="mb-3 text-[12px] font-medium text-zinc-200">Completed tasks per worker</h3>
          {chartData.length === 0 ? (
            <div className="flex h-60 items-center justify-center font-mono text-[11px] text-zinc-600">
              no workers registered
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232327" vertical={false} />
                  <XAxis dataKey="name" stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <YAxis stroke="#71717a" fontSize={11} fontFamily="JetBrains Mono" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#141417",
                      borderColor: "#2e2e33",
                      borderRadius: 5,
                      fontSize: 11,
                      fontFamily: "JetBrains Mono",
                      color: "#f4f4f5",
                    }}
                  />
                  <Bar dataKey="completed" fill="#e4e4e7" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="panel overflow-hidden xl:col-span-7">
          <div className="border-b border-[#232327] px-4 py-2.5">
            <h3 className="text-[12px] font-medium text-zinc-200">Registered worker nodes</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232327] font-mono text-[10px] uppercase text-zinc-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Worker</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Slots</th>
                  <th className="px-3 py-2 font-medium">CPU / Mem</th>
                  <th className="px-3 py-2 font-medium">Done</th>
                  <th className="px-3 py-2 font-medium">Heartbeat</th>
                  <th className="px-3 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b1b1f]">
                {workers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center font-mono text-[11px] text-zinc-600">
                      no worker nodes registered
                    </td>
                  </tr>
                ) : (
                  workers.map((w) => (
                    <tr
                      key={w.id}
                      onClick={() => setSelectedId(w.id)}
                      className={`cursor-pointer transition-colors ${
                        selectedId === w.id ? "bg-[#19191e]" : "hover:bg-[#16161a]"
                      }`}
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-zinc-200">{w.name}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <StatusBadge status={w.status} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                        {w.active_tasks}/{w.concurrency}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                        {w.cpu_percent.toFixed(0)}% · {w.memory_mb.toFixed(0)} MB
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-zinc-200">
                        {w.completed_tasks}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                        {timeAgo(w.last_heartbeat_at)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          disabled={busyId === w.id}
                          onClick={() => handleToggle(w)}
                          className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                            w.status === "offline" || w.simulated_disconnect
                              ? "border-emerald-900/70 bg-emerald-950/25 text-emerald-300 hover:bg-emerald-950/45"
                              : "border-[#2e2e33] bg-[#141417] text-zinc-300 hover:border-red-900/70 hover:text-red-300"
                          }`}
                        >
                          {w.status === "offline" || w.simulated_disconnect ? (
                            <>
                              <Power className="h-3 w-3" /> Reconnect
                            </>
                          ) : (
                            <>
                              <PowerOff className="h-3 w-3" /> Disconnect
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
