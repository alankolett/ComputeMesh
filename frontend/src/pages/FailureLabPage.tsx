import React, { useEffect, useState } from "react";
import { Power, PowerOff, ShieldAlert } from "lucide-react";
import type { FailureEvent, Worker } from "../types";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { formatDateTime, timeAgo } from "../lib/format";

export const FailureLabPage: React.FC<{ workers: Worker[]; onRefreshGlobal: () => void }> = ({
  workers,
  onRefreshGlobal,
}) => {
  const [events, setEvents] = useState<FailureEvent[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [duration, setDuration] = useState<number>(20);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadFailures = () => {
    api.failures(filterType || undefined).then(setEvents).catch(() => {});
  };

  useEffect(() => {
    loadFailures();
    const t = window.setInterval(loadFailures, 2000);
    return () => window.clearInterval(t);
  }, [filterType]);

  const handleDisconnect = async (w: Worker) => {
    setBusyId(w.id);
    try {
      await api.disconnectWorker(w.id, duration, `Failure Lab controlled disconnect (${duration}s)`);
      loadFailures();
      onRefreshGlobal();
    } finally {
      setBusyId(null);
    }
  };

  const handleReconnect = async (w: Worker) => {
    setBusyId(w.id);
    try {
      await api.reconnectWorker(w.id);
      loadFailures();
      onRefreshGlobal();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-slate-100">Controlled Worker Failure Controls</h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Publishes a signed disconnect signal over Redis pub/sub so the target Docker worker genuinely halts
              heartbeats and drops in-flight tasks. The backend monitor automatically detects timeout and requeues work.
            </p>
          </div>
          <label className="flex items-center gap-2 rounded border border-borderc bg-[#0b0f15] px-3 py-1.5 text-xs text-slate-300">
            <span>Disconnect Duration:</span>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="bg-transparent font-mono text-sky-400 focus:outline-none"
            >
              <option value={12} className="bg-surface">12s</option>
              <option value={20} className="bg-surface">20s</option>
              <option value={35} className="bg-surface">35s</option>
              <option value={60} className="bg-surface">60s</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {workers.map((w) => {
            const isDown = w.status === "offline" || w.simulated_disconnect;
            return (
              <div
                key={w.id}
                className={`rounded-lg border p-3.5 transition-colors ${
                  isDown ? "border-rose-500/40 bg-rose-950/15" : "border-borderc bg-[#0b0f15]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-slate-100">{w.name}</span>
                  <StatusBadge status={w.status} />
                </div>
                <div className="mt-2.5 space-y-1 font-mono text-[11px] text-slate-400">
                  <div>active: {w.active_tasks}/{w.concurrency} slots</div>
                  <div>completed: {w.completed_tasks}</div>
                  <div>heartbeat: {timeAgo(w.last_heartbeat_at)}</div>
                </div>
                <div className="mt-3">
                  {isDown ? (
                    <button
                      disabled={busyId === w.id}
                      onClick={() => handleReconnect(w)}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      <Power className="h-3.5 w-3.5" /> Reconnect Node
                    </button>
                  ) : (
                    <button
                      disabled={busyId === w.id}
                      onClick={() => handleDisconnect(w)}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <PowerOff className="h-3.5 w-3.5" /> Disconnect ({duration}s)
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borderc px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-100">Failure & Recovery Audit Log ({events.length})</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              "",
              "disconnect_simulated",
              "heartbeat_missed",
              "worker_offline",
              "task_requeued",
              "worker_recovered",
              "duplicate_rejected",
              "verification_mismatch",
            ].map((et) => (
              <button
                key={et || "all"}
                onClick={() => setFilterType(et)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  filterType === et
                    ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                    : "border-borderc bg-[#0b0f15] text-slate-400 hover:text-slate-200"
                }`}
              >
                {et || "ALL"}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[460px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Worker</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc/60">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No failure or recovery events logged yet. Disconnect a worker above or run the flagship demo.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-elevated/40">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatDateTime(ev.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-200">
                      {ev.event_type}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={ev.severity} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-sky-400">
                      {ev.worker_name || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{ev.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
