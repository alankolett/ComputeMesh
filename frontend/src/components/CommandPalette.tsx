import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Blocks,
  Cpu,
  LayoutDashboard,
  ListChecks,
  Network,
  Play,
  PowerOff,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type { PageKey, Worker } from "../types";

interface ActionItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageKey) => void;
  onRunDemo: () => void;
  workers: Worker[];
  onDisconnectWorker: (worker: Worker) => void;
}> = ({ open, onClose, onNavigate, onRunDemo, workers, onDisconnectWorker }) => {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<ActionItem[]>(() => {
    const items: ActionItem[] = [
      {
        id: "demo",
        group: "Actions",
        label: "Launch Flagship 100-Task Demo",
        hint: "End-to-end fault recovery",
        icon: <Play className="h-3.5 w-3.5 text-zinc-200" />,
        run: onRunDemo,
      },
      { id: "overview", group: "Navigate", label: "Overview", icon: <LayoutDashboard className="h-3.5 w-3.5" />, run: () => onNavigate("overview") },
      { id: "topology", group: "Navigate", label: "Live Worker Topology", icon: <Network className="h-3.5 w-3.5" />, run: () => onNavigate("topology") },
      { id: "jobs", group: "Navigate", label: "Job Explorer", icon: <Cpu className="h-3.5 w-3.5" />, run: () => onNavigate("jobs") },
      { id: "tasks", group: "Navigate", label: "Task Execution Details", icon: <ListChecks className="h-3.5 w-3.5" />, run: () => onNavigate("tasks") },
      { id: "failures", group: "Navigate", label: "Failure Simulation Laboratory", icon: <ShieldAlert className="h-3.5 w-3.5" />, run: () => onNavigate("failures") },
      { id: "verification", group: "Navigate", label: "Result Verification Centre", icon: <ShieldCheck className="h-3.5 w-3.5" />, run: () => onNavigate("verification") },
      { id: "blockchain", group: "Navigate", label: "Blockchain Audit Ledger", icon: <Blocks className="h-3.5 w-3.5" />, run: () => onNavigate("blockchain") },
      { id: "benchmarks", group: "Navigate", label: "Performance Benchmarks", icon: <BarChart3 className="h-3.5 w-3.5" />, run: () => onNavigate("benchmarks") },
    ];
    workers.forEach((w) => {
      items.push({
        id: `toggle-${w.id}`,
        group: "Cluster Nodes",
        label: w.status === "offline" || w.simulated_disconnect ? `Reconnect ${w.name}` : `Disconnect ${w.name}`,
        hint: `${w.status} · ${w.completed_tasks} done`,
        icon: <PowerOff className="h-3.5 w-3.5 text-amber-400" />,
        run: () => onDisconnectWorker(w),
      });
    });
    return items;
  }, [workers, onNavigate, onRunDemo, onDisconnectWorker]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.hint || "").toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!open) return null;

  const groups = Array.from(new Set(filtered.map((i) => i.group)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        className="panel animate-view w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#232327] px-4 py-3">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, launch demo, or control a worker…"
            className="flex-1 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-[#1a1a1f] hover:text-zinc-200"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center font-mono text-[11px] text-zinc-500">No matching commands.</div>
          ) : (
            groups.map((group) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  {group}
                </div>
                {filtered
                  .filter((i) => i.group === group)
                  .map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-2 text-left text-xs text-zinc-200 transition-colors hover:bg-[#1a1a1f]"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="text-zinc-400">{item.icon}</span>
                        <span className="font-medium">{item.label}</span>
                      </span>
                      {item.hint && <span className="font-mono text-[10px] text-zinc-500">{item.hint}</span>}
                    </button>
                  ))}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-[#232327] bg-[#0c0c0f] px-4 py-2 font-mono text-[10px] text-zinc-500">
          <span>ComputeMesh Command</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
};
