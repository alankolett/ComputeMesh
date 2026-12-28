import React, { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardOverview, Job, LiveEvent, PageKey, Worker } from "./types";
import { api } from "./lib/api";
import { connectEventStream } from "./lib/stream";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { CommandPalette } from "./components/CommandPalette";
import { OverviewPage } from "./pages/OverviewPage";
const TopologyPage = React.lazy(() => import("./pages/TopologyPage").then(m => ({ default: m.TopologyPage })));
import { JobsPage } from "./pages/JobsPage";
import { TaskDetailPage } from "./pages/TaskDetailPage";
import { FailureLabPage } from "./pages/FailureLabPage";
import { VerificationPage } from "./pages/VerificationPage";
import { BlockchainPage } from "./pages/BlockchainPage";
const BenchmarksPage = React.lazy(() => import("./pages/BenchmarksPage").then(m => ({ default: m.BenchmarksPage })));

export const App: React.FC = () => {
  const [startCreating, setStartCreating] = useState(false);
  const [launching, setLaunching] = useState(false);
  const refreshing = useRef(false);
  const [page, setPage] = useState<PageKey>("overview");
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [latestDemo, setLatestDemo] = useState<Job | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone?: "default" | "error" } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  const showToast = (msg: string, tone: "default" | "error" = "default") => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast(null), 4000);
  };

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const [ov, demo] = await Promise.all([api.overview(), api.latestDemo().catch(() => undefined)]);
      setOverview(ov);
      if (demo !== undefined) setLatestDemo(demo);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Backend API unreachable.");
    } finally {
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = window.setInterval(refresh, 3000);
    return () => window.clearInterval(poll);
  }, [refresh]);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [page]);

  useEffect(() => {
    return connectEventStream(
      (evt) => {
        setEvents((prev) => [...prev.slice(-119), evt]);
        if (
          ["worker_offline", "task_requeued", "job_completed", "blockchain_recorded"].includes(
            evt.type
          )
        ) {
          refresh();
        }
      },
      (hist) => setEvents(hist),
      (connected) => setWsConnected(connected)
    );
  }, [refresh]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((open) => !open);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const demoRunning = launching || Boolean(latestDemo && ["queued", "running", "verifying"].includes(latestDemo.status));

  const handleRunDemo = async () => {
    if (demoRunning) return;
    setLaunching(true);
    try {
      const job = await api.runDemo({ total_tasks: 100, task_type: "edge_detect", disconnect_after_tasks: 28 });
      setLatestDemo(job);
      setPage("overview");
      showToast("Recovery demo Â· " + job.status);
      refresh();
    } catch (err) {
      showToast(`Failed to launch demo: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setLaunching(false);
    }
  };

  const handleToggleWorker = async (worker: Worker) => {
    try {
      if (worker.status === "offline" || worker.simulated_disconnect) {
        await api.reconnectWorker(worker.id);
        showToast(`Reconnect signal sent to ${worker.name}.`);
      } else {
        await api.disconnectWorker(worker.id, 30, "Command Palette disconnect simulation");
        showToast(`Disconnect simulation triggered on ${worker.name}.`);
      }
      refresh();
    } catch (err) {
      showToast(`Worker action failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  };

  const navigate = (nextPage: PageKey, jobId?: string) => {
    setStartCreating(false);
    setSelectedJobId(jobId ?? null);
    setPage(nextPage);
  };

  const openTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setPage("tasks");
  };

  return (
    <div className="app-backdrop flex h-screen overflow-hidden text-zinc-100">
      <Sidebar
        active={page}
        onSelect={navigate}
        onlineWorkers={overview?.metrics.online_workers ?? 0}
        totalWorkers={overview?.metrics.total_workers ?? 0}
        wsConnected={wsConnected}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          page={page}
          onRefresh={refresh}
          onRunDemo={handleRunDemo}
          onOpenCommand={() => setCommandOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          demoRunning={demoRunning}
        />

        <main ref={mainRef} className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {apiError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2.5 text-xs text-red-300">
              <span className="font-mono text-[11px]">api error: {apiError}</span>
              <button
                type="button"
                onClick={refresh}
                className="rounded border border-red-800/70 bg-transparent px-2.5 py-1 font-mono text-[11px] text-red-200 transition-colors hover:bg-red-950/60"
              >
                Retry
              </button>
            </div>
          )}

          <React.Suspense fallback={<p role="status">Loading view…</p>}>
          {page === "overview" && (!apiError || overview) && (
            <OverviewPage
              data={overview}
              events={wsConnected ? events : []}
              latestDemo={latestDemo}
              onNavigate={navigate}
              onCreate={() => { setStartCreating(true); setSelectedJobId(null); setPage("jobs"); }}
            />
          )}
          {page === "topology" && (
            <TopologyPage
              workers={overview?.workers || []}
              events={wsConnected ? events : []}
              queueDepth={Number(overview?.queue.queued_count || 0)}
              blockchainConnected={Boolean(overview?.blockchain.connected)}
              onRefresh={refresh}
            />
          )}
          {page === "jobs" && (
            <JobsPage
              startCreating={startCreating}
              initialJobId={selectedJobId}
              onSelectTask={openTask}
              onRefreshGlobal={refresh}
            />
          )}
          {page === "tasks" && <TaskDetailPage initialTaskId={selectedTaskId} />}
          {page === "failures" && (
            <FailureLabPage workers={overview?.workers || []} onRefreshGlobal={refresh} />
          )}
          {page === "verification" && <VerificationPage onSelectTask={openTask} />}
          {page === "blockchain" && <BlockchainPage />}
          {page === "benchmarks" && <BenchmarksPage />}
          </React.Suspense>
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={navigate}
        onRunDemo={handleRunDemo}
        workers={overview?.workers || []}
        onDisconnectWorker={handleToggleWorker}
      />

      {toast && (
        <div
          className={`animate-view fixed bottom-5 right-5 z-50 rounded-[5px] border px-3.5 py-2 font-mono text-[11px] ${
            toast.tone === "error"
              ? "border-red-900/70 bg-[#1a0d0f] text-red-300"
              : "border-[#36363c] bg-[#141417] text-zinc-100"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};

export default App;
