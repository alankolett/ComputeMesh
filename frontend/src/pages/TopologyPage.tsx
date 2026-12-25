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
  const selected = workers.find((w) => w.id === selectedId) || null;

  const chartData = workers.map((w) => ({
    name: w.name,
    completed: w.completed_tasks,
    cpu: w.cpu_percent,
    memory: Math.round(w.memory_mb),
  }));

  const handleToggle = async (worker: Worker) => {
    if (worker.status === "offline" || worker.simulated_disconnect) {
      await api.reconnectWorker(worker.id);
    } else {
      await api.disconnectWorker(worker.id, 30, "Manual toggle from Live Topology");
    }
    onRefresh();
  };

  return (
    <div className="animate-view space-y-5">
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className={`panel p-5 ${selected ? "xl:col-span-8" : "xl:col-span-12"}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Interactive Mesh Service Map</h2>
              <p className="text-xs text-slate-400">
                Click any Docker worker node to open its live telemetry inspector & disconnect controls.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Online
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-400" /> Busy
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Degraded
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" /> Offline
              </span>
            </div>
          </div>
          <TopologyCanvas
            workers={workers}
            events={events}
            queueDepth={queueDepth}
            blockchainConnected={blockchainConnected}
            height={365}
            selectedWorkerId={selectedId}
            onWorkerClick={(w) => setSelectedId(w.id === selectedId ? null : w.id)}
          />
        </div>

        {/* Slide-in Worker Inspector Drawer */}
        {selected && (
          <aside className="panel animate-drawer flex flex-col justify-between p-5 xl:col-span-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
                    <Server className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-100">{selected.name}</div>
                    <div className="font-mono text-[10px] text-slate-500">{selected.hostname}</div>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedId(null)}
                  className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-slate-100"
                  aria-label="Close inspector"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Node Health</span>
                <StatusBadge status={selected.status} />
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-slate-500">CPU Load</div>
                  <div className="mt-1 text-base font-semibold text-sky-400 tabular-nums">
                    {selected.cpu_percent.toFixed(1)}%
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-slate-500">Memory RSS</div>
                  <div className="mt-1 text-base font-semibold text-slate-100 tabular-nums">
                    {selected.memory_mb.toFixed(0)} MB
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-slate-500">Active Slots</div>
                  <div className="mt-1 text-base font-semibold text-slate-100 tabular-nums">
                    {selected.active_tasks}/{selected.concurrency}
                  </div>
                </div>
                <div className="panel-elevated p-3">
                  <div className="text-[10px] uppercase text-slate-500">Completed</div>
                  <div className="mt-1 text-base font-semibold text-emerald-400 tabular-nums">
                    {selected.completed_tasks}
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-[11px]">
                <div className="flex justify-between font-mono text-slate-400">
                  <span>Last Heartbeat</span>
                  <span className="text-slate-200">{timeAgo(selected.last_heartbeat_at)}</span>
                </div>
                <div className="flex justify-between font-mono text-slate-400">
                  <span>Registered</span>
                  <span className="text-slate-300">{formatDateTime(selected.registered_at)}</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-500">
                  <Cpu className="h-3 w-3" /> Allowlisted Kernels
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.supported_tasks.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={() => handleToggle(selected)}
              className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                selected.status === "offline" || selected.simulated_disconnect
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
              }`}
            >
              {selected.status === "offline" || selected.simulated_disconnect ? (
                <>
                  <Power className="h-3.5 w-3.5" /> Reconnect Node
                </>
              ) : (
                <>
                  <PowerOff className="h-3.5 w-3.5" /> Simulate Disconnect (30s)
                </>
              )}
            </button>
          </aside>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel p-4 xl:col-span-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Completed Tasks per Worker</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#64748b" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0c1118",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="completed" fill="#38bdf8" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel overflow-hidden xl:col-span-7">
          <div className="border-b border-white/[0.06] px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-100">Registered Worker Nodes</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] bg-black/25 font-mono text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Worker</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Slots</th>
                  <th className="px-3 py-2.5">CPU / Mem</th>
                  <th className="px-3 py-2.5">Done</th>
                  <th className="px-3 py-2.5">Heartbeat</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {workers.map((w) => (
                  <tr
                    key={w.id}
                    onClick={() => setSelectedId(w.id)}
                    className={`cursor-pointer transition-colors ${
                      selectedId === w.id ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-200">{w.name}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                      {w.active_tasks}/{w.concurrency}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-300">
                      {w.cpu_percent.toFixed(0)}% · {w.memory_mb.toFixed(0)} MB
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-emerald-400">{w.completed_tasks}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-400">
                      {timeAgo(w.last_heartbeat_at)}
                    </td>
                    <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleToggle(w)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          w.status === "offline" || w.simulated_disconnect
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                            : "border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
