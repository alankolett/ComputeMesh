import React from "react";
import {
  Activity,
  BarChart3,
  Blocks,
  Cpu,
  LayoutDashboard,
  ListChecks,
  Network,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { PageKey } from "../types";

interface NavItem {
  key: PageKey;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { key: "topology", label: "Live Topology", icon: <Network className="h-4 w-4" /> },
  { key: "jobs", label: "Job Explorer", icon: <Cpu className="h-4 w-4" /> },
  { key: "tasks", label: "Task Details", icon: <ListChecks className="h-4 w-4" /> },
  { key: "failures", label: "Failure Lab", icon: <ShieldAlert className="h-4 w-4" /> },
  { key: "verification", label: "Verification", icon: <ShieldCheck className="h-4 w-4" /> },
  { key: "blockchain", label: "Blockchain Ledger", icon: <Blocks className="h-4 w-4" /> },
  { key: "benchmarks", label: "Benchmarks", icon: <BarChart3 className="h-4 w-4" /> },
];

export const Sidebar: React.FC<{
  active: PageKey;
  onSelect: (key: PageKey) => void;
  onlineWorkers: number;
  totalWorkers: number;
  wsConnected: boolean;
}> = ({ active, onSelect, onlineWorkers, totalWorkers, wsConnected }) => (
  <aside className="flex w-60 shrink-0 flex-col border-r border-borderc bg-[#0b0f15]">
    <div className="flex items-center gap-2.5 border-b border-borderc px-4 py-4">
      <div className="flex h-8 w-8 items-center justify-center rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-400">
        <Activity className="h-4 w-4" />
      </div>
      <div>
        <div className="text-sm font-semibold tracking-tight text-slate-100">ComputeMesh</div>
        <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Control Plane v1</div>
      </div>
    </div>

    <nav className="flex-1 space-y-0.5 px-2.5 py-3">
      {NAV_ITEMS.map((item) => {
        const isActive = active === item.key;
        return (
          <button
            key={item.key}
            id={`nav-${item.key}`}
            onClick={() => onSelect(item.key)}
            className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] font-medium transition-colors ${
              isActive
                ? "bg-elevated text-sky-400"
                : "text-slate-400 hover:bg-surface hover:text-slate-200"
            }`}
          >
            <span className={isActive ? "text-sky-400" : "text-slate-500"}>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>

    <div className="border-t border-borderc p-3.5 text-xs">
      <div className="flex items-center justify-between text-slate-400">
        <span>Workers Online</span>
        <span className="font-mono font-semibold text-slate-200 tabular-nums">
          {onlineWorkers}/{totalWorkers}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-slate-400">
        <span>Event Stream</span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
          <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? "bg-emerald-400" : "bg-amber-400"}`} />
          <span className={wsConnected ? "text-emerald-400" : "text-amber-400"}>
            {wsConnected ? "LIVE" : "POLLING"}
          </span>
        </span>
      </div>
    </div>
  </aside>
);
