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
  <header className="flex h-[72px] shrink-0 items-center gap-2 border-b px-4 sm:px-7">
    <button className="lg:hidden" aria-label="Open menu" onClick={onOpenMobileMenu}><Menu size={20}/></button>
    <h1 className="mr-auto text-lg sm:text-2xl font-semibold tracking-tight">{PAGE_TITLES[page]}</h1>
    <button className="action" aria-label="Command palette" onClick={onOpenCommand}>
      <Search size={16}/><span className="hidden md:inline">Search commands</span><kbd className="kbd hidden md:flex">Ctrl K</kbd>
    </button>
    <button className="action" aria-label="Refresh" onClick={onRefresh}><RefreshCw size={16}/></button>
    <button className="action primary" disabled={demoRunning} onClick={onRunDemo}>
      <Play size={15} fill="currentColor"/>{demoRunning ? "Running…" : "Run demo"}
    </button>
  </header>
);
