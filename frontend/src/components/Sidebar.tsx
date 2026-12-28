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
  { key: "overview", label: "Overview", icon: <LayoutDashboard className="h-[17px] w-[17px]" /> },
  { key: "topology", label: "Live Topology", icon: <Network className="h-[17px] w-[17px]" /> },
  { key: "jobs", label: "Job Explorer", icon: <Cpu className="h-[17px] w-[17px]" /> },
  { key: "tasks", label: "Task Details", icon: <ListChecks className="h-[17px] w-[17px]" /> },
  { key: "failures", label: "Failure Lab", icon: <ShieldAlert className="h-[17px] w-[17px]" /> },
  { key: "verification", label: "Verification", icon: <ShieldCheck className="h-[17px] w-[17px]" /> },
  { key: "blockchain", label: "Blockchain Ledger", icon: <Blocks className="h-[17px] w-[17px]" /> },
  { key: "benchmarks", label: "Benchmarks", icon: <BarChart3 className="h-[17px] w-[17px]" /> },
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
      <div className="flex items-center justify-between border-b border-[#232327] h-[72px] px-5">
        <div className="flex items-center gap-2">
          <svg width="30" height="32" viewBox="0 0 30 32" fill="none" aria-hidden="true">
            <path d="M1 9 15 1 29 9 15 17Z" fill="#a69aff"/>
            <path d="M1 14 15 22 29 14M1 21 15 29 29 21" stroke="#806aff" strokeWidth="4" strokeLinejoin="round"/>
          </svg>
          <span className="text-lg font-semibold tracking-tight">ComputeMesh</span>
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3">
        {NAV_ITEMS.map((item) => {
          const isActive = active === item.key;
          return (
            <React.Fragment key={item.key}>
            {(["overview","jobs","failures"].includes(item.key)) && <div className="nav-group">
              {item.key === "overview" ? "Monitor" : item.key === "jobs" ? "Workloads" : "Tools"}
            </div>}
            <button
              aria-current={isActive ? "page" : undefined}
              id={`nav-${item.key}`}
              onClick={() => {
                onSelect(item.key);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 mb-1 text-left text-[13px] transition-colors ${
                isActive
                  ? "bg-[#1c1c21] font-medium text-zinc-100"
                  : "font-normal text-zinc-400 hover:bg-[#141418] hover:text-zinc-200"
              }`}
            >
              <span className={isActive ? "text-zinc-100" : "text-zinc-500"}>{item.icon}</span>
              <span>{item.label}</span>
            </button></React.Fragment>
          );
        })}
      </nav>

      <div className="space-y-1.5 border-t border-[#232327] px-4 py-3 font-mono text-[11px] text-zinc-500">
        <div className="flex items-center justify-between">
          <span>Workers</span>
          <span className="tabular-nums text-zinc-300">
            {onlineWorkers}/{totalWorkers} online
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Updates</span>
          <span className="inline-flex items-center gap-1.5 text-zinc-300">
            <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? "bg-emerald-500" : "bg-amber-500"}`} />
            {wsConnected ? "Live" : "Polling"}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-56 shrink-0 border-r border-[#232327] bg-[#0b0b0e] lg:block">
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
