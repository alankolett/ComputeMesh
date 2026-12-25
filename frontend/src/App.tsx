import React, { useCallback, useEffect, useState } from "react";
import type { DashboardOverview, Job, LiveEvent, PageKey } from "./types";
import { api } from "./lib/api";
import { connectEventStream } from "./lib/stream";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { OverviewPage } from "./pages/OverviewPage";
import { TopologyPage } from "./pages/TopologyPage";
import { JobsPage } from "./pages/JobsPage";
import { TaskDetailPage } from "./pages/TaskDetailPage";
import { FailureLabPage } from "./pages/FailureLabPage";
import { VerificationPage } from "./pages/VerificationPage";
import { BlockchainPage } from "./pages/BlockchainPage";
import { BenchmarksPage } from "./pages/BenchmarksPage";

export const App: React.FC = () => {
  const [page, setPage] = useState<PageKey>("overview");
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [latestDemo, setLatestDemo] = useState<Job | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const refresh = useCallback(async () => {
    try {
      const [ov, demo] = await Promise.all([api.overview(), api.latestDemo()]);
      setOverview(ov);
      setLatestDemo(demo);
    } catch {
      // Backend might be warming up
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = window.setInterval(refresh, 2500);
    return () => window.clearInterval(poll);
  }, [refresh]);

  useEffect(() => {
    return connectEventStream(
      (evt) => {
        setEvents((prev) => [...prev.slice(-119), evt]);
        if (
          ["task_completed", "worker_offline", "task_requeued", "job_completed", "blockchain_recorded"].includes(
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

  const demoRunning = Boolean(latestDemo && ["queued", "running", "verifying"].includes(latestDemo.status));

  const handleRunDemo = async () => {
    try {
      const job = await api.runDemo({ total_tasks: 100, task_type: "edge_detect", disconnect_after_tasks: 28 });
      setLatestDemo(job);
      setPage("overview");
      showToast("Flagship 100-task demo launched across Docker workers.");
      refresh();
    } catch (err) {
      showToast(`Failed to launch demo: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const navigate = (nextPage: PageKey, jobId?: string) => {
    if (jobId) setSelectedJobId(jobId);
    setPage(nextPage);
  };

  const openTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setPage("tasks");
  };

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-slate-100">
      <Sidebar
        active={page}
        onSelect={setPage}
        onlineWorkers={overview?.metrics.online_workers ?? 0}
        totalWorkers={overview?.metrics.total_workers ?? 0}
        wsConnected={wsConnected}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar page={page} onRefresh={refresh} onRunDemo={handleRunDemo} demoRunning={demoRunning} />

        <main className="flex-1 overflow-y-auto p-6">
          {page === "overview" && (
            <OverviewPage
              data={overview}
              events={events}
              latestDemo={latestDemo}
              onNavigate={navigate}
              onRunDemo={handleRunDemo}
              demoRunning={demoRunning}
            />
          )}
          {page === "topology" && (
            <TopologyPage
              workers={overview?.workers || []}
              events={events}
              queueDepth={Number(overview?.queue.queued_count || 0)}
              blockchainConnected={Boolean(overview?.blockchain.connected)}
              onRefresh={refresh}
            />
          )}
          {page === "jobs" && (
            <JobsPage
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
        </main>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-md border border-sky-500/40 bg-[#0f1722] px-4 py-2.5 text-xs font-medium text-sky-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
