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
  const [error, setError] = useState<string | null>(null);

  const loadFailures = () => {
    api
      .failures(filterType || undefined)
      .then((list) => {
        setEvents(list);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  useEffect(() => {
    loadFailures();
    const t = window.setInterval(loadFailures, 2000);
    return () => window.clearInterval(t);
  }, [filterType]);

  const handleDisconnect = async (w: Worker) => {
    setBusyId(w.id);
    setError(null);
    try {
      await api.disconnectWorker(w.id, duration, `Failure Lab controlled disconnect (${duration}s)`);
      loadFailures();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleReconnect = async (w: Worker) => {
    setBusyId(w.id);
    setError(null);
    try {
      await api.reconnectWorker(w.id);
      loadFailures();
      onRefreshGlobal();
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

      <section className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <h2 className="text-[13px] font-medium text-zinc-100">Controlled Worker Failure Controls</h2>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Publishes a disconnect signal over Redis pub/sub so the target Docker worker halts heartbeats and drops
              in-flight tasks. The monitor automatically detects timeout and requeues work.
            </p>
          </div>
          <label className="flex items-center gap-2 rounded-[4px] border border-[#2e2e33] bg-[#141417] px-3 py-1.5 font-mono text-[11px] text-zinc-400">
            <span>duration</span>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="bg-transparent font-mono text-zinc-100 focus:outline-none"
            >
              <option value={12} className="bg-[#141417]">12s</option>
              <option value={20} className="bg-[#141417]">20s</option>
              <option value={35} className="bg-[#141417]">35s</option>
              <option value={60} className="bg-[#141417]">60s</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {workers.length === 0 ? (
            <div className="col-span-full py-6 text-center font-mono text-[11px] text-zinc-500">
              no workers registered
            </div>
          ) : (
            workers.map((w) => {
              const isDown = w.status === "offline" || w.simulated_disconnect;
              return (
                <div
                  key={w.id}
                  className={`rounded-[5px] border p-3.5 transition-colors ${
                    isDown ? "border-red-900/70 bg-red-950/15" : "border-[#232327] bg-[#141417]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium text-zinc-100">{w.name}</span>
                    <StatusBadge status={w.status} />
                  </div>
                  <div className="mt-2.5 space-y-1 font-mono text-[10.5px] text-zinc-500">
                    <div>slots: {w.active_tasks}/{w.concurrency}</div>
                    <div>completed: {w.completed_tasks}</div>
                    <div>heartbeat: {timeAgo(w.last_heartbeat_at)}</div>
                  </div>
                  <div className="mt-3">
                    {isDown ? (
                      <button
                        disabled={busyId === w.id}
                        onClick={() => handleReconnect(w)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-[4px] border border-emerald-900/70 bg-emerald-950/30 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-950/50 disabled:opacity-50"
                      >
                        <Power className="h-3 w-3" /> Reconnect
                      </button>
                    ) : (
                      <button
                        disabled={busyId === w.id}
                        onClick={() => handleDisconnect(w)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-[4px] border border-red-900/70 bg-red-950/25 py-1.5 text-[11px] font-medium text-red-300 hover:bg-red-950/45 disabled:opacity-50"
                      >
                        <PowerOff className="h-3 w-3" /> Disconnect ({duration}s)
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232327] px-4 py-3">
          <h3 className="text-[12px] font-medium text-zinc-200">
            Failure & recovery audit log ({events.length})
          </h3>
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
                className={`rounded-[4px] border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  filterType === et
                    ? "border-zinc-400 bg-[#1a1a1f] text-zinc-100"
                    : "border-[#232327] bg-[#141417] text-zinc-500 hover:text-zinc-200"
                }`}
              >
                {et || "all"}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[460px] overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-[#232327] bg-[#141417] font-mono text-[10px] uppercase text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Timestamp</th>
                <th className="px-4 py-2 font-medium">Event</th>
                <th className="px-4 py-2 font-medium">Severity</th>
                <th className="px-4 py-2 font-medium">Worker</th>
                <th className="px-4 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b1b1f]">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center font-mono text-[11px] text-zinc-500">
                    No failure or recovery events logged yet.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#141417]">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                      {formatDateTime(ev.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-zinc-200">
                      {ev.event_type}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <StatusBadge status={ev.severity} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                      {ev.worker_name || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300">{ev.message}</td>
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
