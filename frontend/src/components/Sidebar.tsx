import React from "react";
import {
  BarChart3,
  Blocks,
  Cpu,
  LayoutDashboard,
  ListChecks,
  Network,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type { PageKey } from "../types";

interface NavItem {
  key: PageKey;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview", icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { key: "topology", label: "Live Topology", icon: <Network className="h-3.5 w-3.5" /> },
  { key: "jobs", label: "Job Explorer", icon: <Cpu className="h-3.5 w-3.5" /> },
  { key: "tasks", label: "Task Details", icon: <ListChecks className="h-3.5 w-3.5" /> },
  { key: "failures", label: "Failure Lab", icon: <ShieldAlert className="h-3.5 w-3.5" /> },
  { key: "verification", label: "Verification", icon: <ShieldCheck className="h-3.5 w-3.5" /> },
  { key: "blockchain", label: "Blockchain Ledger", icon: <Blocks className="h-3.5 w-3.5" /> },
  { key: "benchmarks", label: "Benchmarks", icon: <BarChart3 className="h-3.5 w-3.5" /> },
];

export const Sidebar: React.FC<{
  active: PageKey;
  onSelect: (key: PageKey) => void;
  onlineWorkers: number;
  totalWorkers: number;
  wsConnected: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}> = ({ active, onSelect, onlineWorkers, totalWorkers, wsConnected, mobileOpen, onCloseMobile }) => {
  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#232327] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <rect x="1.5" y="1.5" width="6" height="6" rx="1" stroke="#fafafa" strokeWidth="1.5" />
            <rect x="10.5" y="1.5" width="6" height="6" rx="1" stroke="#71717a" strokeWidth="1.5" />
            <rect x="1.5" y="10.5" width="6" height="6" rx="1" stroke="#71717a" strokeWidth="1.5" />
            <rect x="10.5" y="10.5" width="6" height="6" rx="1" fill="#fafafa" />
          </svg>
          <span className="text-[13px] font-semibold tracking-tight text-zinc-100">ComputeMesh</span>
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        {NAV_ITEMS.map((item) => {
          const isActive = active === item.key;
          return (
            <button
              key={item.key}
              id={`nav-${item.key}`}
              onClick={() => {
                onSelect(item.key);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                isActive
                  ? "bg-[#1c1c21] font-medium text-zinc-100"
                  : "font-normal text-zinc-400 hover:bg-[#141418] hover:text-zinc-200"
              }`}
            >
              <span className={isActive ? "text-zinc-100" : "text-zinc-500"}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-1.5 border-t border-[#232327] px-4 py-3 font-mono text-[11px] text-zinc-500">
        <div className="flex items-center justify-between">
          <span>nodes</span>
          <span className="tabular-nums text-zinc-300">
            {onlineWorkers}/{totalWorkers} online
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>stream</span>
          <span className="inline-flex items-center gap-1.5 text-zinc-300">
            <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? "bg-emerald-500" : "bg-amber-500"}`} />
            {wsConnected ? "live" : "poll"}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-52 shrink-0 border-r border-[#232327] bg-[#0b0b0e] lg:block">
        {content}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/75" onClick={onCloseMobile} />
          <aside className="relative z-10 w-60 max-w-[80vw] border-r border-[#232327] bg-[#0b0b0e]">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
