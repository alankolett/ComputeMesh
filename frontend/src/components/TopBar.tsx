import React from "react";
import { Menu, Play, RefreshCw, Search } from "lucide-react";
import type { PageKey } from "../types";

const PAGE_TITLES: Record<PageKey, string> = {
  overview: "Overview",
  topology: "Live Topology",
  jobs: "Job Explorer",
  tasks: "Task Details",
  failures: "Failure Lab",
  verification: "Verification",
  blockchain: "Blockchain Ledger",
  benchmarks: "Benchmarks",
};

export const TopBar: React.FC<{
  page: PageKey;
  onRefresh: () => void;
  onRunDemo: () => void;
  onOpenCommand: () => void;
  onOpenMobileMenu: () => void;
  demoRunning: boolean;
}> = ({ page, onRefresh, onRunDemo, onOpenCommand, onOpenMobileMenu, demoRunning }) => (
  <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#232327] bg-[#09090b]/95 px-4 sm:px-6">
    <div className="flex min-w-0 items-center gap-2.5">
      <button
        onClick={onOpenMobileMenu}
        className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="h-4 w-4" />
      </button>
      <div className="flex items-center gap-2 font-mono text-[12px]">
        <span className="hidden text-zinc-500 sm:inline">local-cluster</span>
        <span className="hidden text-zinc-700 sm:inline">/</span>
        <h1 className="font-sans text-[13px] font-medium text-zinc-100">{PAGE_TITLES[page]}</h1>
      </div>
    </div>

    <div className="flex items-center gap-2">
      <button
        onClick={onOpenCommand}
        className="hidden h-7 items-center gap-2 rounded-[5px] border border-[#27272a] bg-[#111114] px-2.5 text-[11px] text-zinc-400 hover:border-[#3f3f46] hover:text-zinc-200 md:inline-flex"
      >
        <Search className="h-3 w-3" />
        <span>Search</span>
        <span className="kbd">⌘K</span>
      </button>
      <button
        id="btn-refresh"
        onClick={onRefresh}
        className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[#27272a] bg-[#111114] px-2.5 text-[11px] font-medium text-zinc-300 hover:border-[#3f3f46] hover:text-zinc-100"
        title="Refresh"
      >
        <RefreshCw className="h-3 w-3" />
        <span className="hidden sm:inline">Refresh</span>
      </button>
      <button
        id="btn-run-demo-top"
        onClick={onRunDemo}
        disabled={demoRunning}
        className="inline-flex h-7 items-center gap-1.5 rounded-[5px] bg-zinc-100 px-3 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Play className="h-2.5 w-2.5 fill-current" />
        <span>{demoRunning ? "Running…" : "Run 100-task demo"}</span>
      </button>
    </div>
  </header>
);
