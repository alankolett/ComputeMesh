import React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Power, PowerOff } from "lucide-react";
import type { LiveEvent, Worker } from "../types";
import { TopologyCanvas } from "../components/TopologyCanvas";
import { StatusBadge } from "../components/StatusBadge";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";

export const TopologyPage: React.FC<{
  workers: Worker[];
  events: LiveEvent[];
  queueDepth: number;
  blockchainConnected: boolean;
  onRefresh: () => void;
}> = ({ workers, events, queueDepth, blockchainConnected, onRefresh }) => {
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
    <div className="space-y-5">
      <section className="panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Mesh Routing Topology</h2>
            <p className="text-xs text-slate-400">
              Animated dots indicate active tasks routed from Redis+RQ to healthy Docker workers.
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Online
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> Executing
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
          height={370}
          onWorkerClick={handleToggle}
        />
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
                    backgroundColor: "#0f141b",
                    borderColor: "#263244",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="completed" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel overflow-hidden xl:col-span-7">
          <div className="border-b border-borderc px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-100">Registered Worker Nodes</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-2.5 py-2">Worker</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2">Slots</th>
                  <th className="px-2.5 py-2">CPU / Mem</th>
                  <th className="px-2.5 py-2">Done</th>
                  <th className="px-2.5 py-2">Heartbeat</th>
                  <th className="px-2.5 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc/60">
                {workers.map((w) => (
                  <tr key={w.id} className="hover:bg-elevated/50">
                    <td className="px-2.5 py-2">
                      <div className="font-mono font-semibold text-slate-200">{w.name}</div>
                    </td>
                    <td className="px-2.5 py-2">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums text-slate-300">
                      {w.active_tasks}/{w.concurrency}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-slate-300">
                      {w.cpu_percent.toFixed(0)}% · {w.memory_mb.toFixed(0)} MB
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums text-emerald-400">
                      {w.completed_tasks}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px] text-slate-400">
                      {timeAgo(w.last_heartbeat_at)}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <button
                        onClick={() => handleToggle(w)}
                        className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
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
