import { ArrowUpRight, Boxes, CheckCheck, Cpu, Layers, Plus, ShieldCheck, Timer } from "lucide-react";
import type { DashboardOverview, Job, LiveEvent, PageKey } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { MeshMap } from "../components/MeshMap";
import { EventFeed } from "../components/EventFeed";
import { api } from "../lib/api";
import { formatMs, timeAgo } from "../lib/format";

interface Props {
  data: DashboardOverview | null;
  events: LiveEvent[];
  latestDemo: Job | null;
  onNavigate: (page: PageKey, jobId?: string) => void;
  onCreate: () => void;
}

export function OverviewPage({data, events, latestDemo, onNavigate, onCreate}: Props) {
  if (!data) return <div role="status" className="panel p-6">Connecting to the cluster…</div>;
  const { metrics: m, workers, recent_jobs: jobs, queue } = data;
  const stats = [
    {title:"Workers online", value:m.online_workers, suffix:" / " + m.total_workers, icon:Cpu, color:"#ab98ff", detail:m.offline_workers+" offline · "+m.degraded_workers+" degraded", page:"topology"},
    {title:"Active jobs", value:m.active_jobs, icon:Layers, color:"#6bb7ff", detail:m.queued_tasks+" tasks queued", page:"jobs"},
    {title:"Tasks completed", value:m.completed_tasks, icon:CheckCheck, color:"#47dcb0", detail:m.retried_tasks+" retried · "+m.failed_tasks+" failed", page:"tasks"},
    {title:"Verified results", value:m.verified_count, icon:ShieldCheck, color:"#ffba70", detail:m.mismatch_count+" mismatches", page:"verification"}
  ] as const;
  const feed = events.some(e => e.type !== "worker_heartbeat") ? events : data.recent_events;

  return <div className="dashboard animate-view">
    <section className="stats">
      {stats.map(s => <button key={s.title} className="panel stat" onClick={() => onNavigate(s.page)}>
        <span className="flex items-center gap-2"><s.icon size={18} color={s.color}/>{s.title}</span>
        <strong>{s.value.toLocaleString()}{"suffix" in s && <small>{s.suffix}</small>}</strong>
        <span className="muted">{s.detail}</span>
      </button>)}
    </section>
    <div className="overview-grid">
      <section className="panel flex flex-col">
        <div className="section-title"><h2>Network topology</h2>
          <button onClick={() => onNavigate("topology")}>Explore <ArrowUpRight size={15}/></button>
        </div>
        <button className="mesh flex flex-1 items-center justify-center" onClick={() => onNavigate("topology")} aria-label="Explore network topology">
          {workers.length ? <MeshMap workers={workers}/> : <div className="p-8">No workers registered. Check the worker services.</div>}
        </button>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 muted border-t">
          <span className={queue.connected ? "text-emerald-300" : "text-rose-400"}>●</span>
          {queue.backend === "vercel-inprocess" ? "In-process simulation" : String(queue.backend)}
          {workers.length > 8 && " · First 8 workers"}
          <Timer size={14} className="ml-auto"/> {m.completed_tasks ? formatMs(m.avg_task_ms) : "—"} avg
        </div>
      </section>
      <section className="panel">
        <div className="section-title"><h2>Worker health</h2><button onClick={() => onNavigate("failures")}>Manage <ArrowUpRight size={15}/></button></div>
        <div className="max-h-[370px] overflow-auto px-5">
          {workers.map(w => <div key={w.id} className="worker">
            <div className="flex items-center gap-2"><Boxes size={16} color="#a598f6"/>{w.name}<div className="ml-auto"><StatusBadge status={w.status}/></div></div>
            <div className="mt-2 flex gap-3 items-center muted">
              <span>{w.completed_tasks} tasks</span>
              <div className="meter flex-1"><div style={{width: Math.min(100,w.active_tasks/Math.max(w.concurrency,1)*100)+"%"}}/></div>
              {w.active_tasks}/{w.concurrency} slots
            </div>
          </div>)}
          {!workers.length && <p className="py-6 muted">Waiting for workers to register.</p>}
        </div>
      </section>
    </div>
    <section className="panel">
      <div className="section-title"><h2>Recent jobs</h2>
        <button onClick={() => onNavigate("jobs")}>View all <ArrowUpRight size={15}/></button>
        <button className="action" onClick={onCreate}><Plus size={15}/>New job</button>
      </div>
      {jobs.map(j => <button key={j.id} className="job-row" onClick={() => onNavigate("jobs", j.id)}>
        <span className="truncate">{j.title}</span><StatusBadge status={j.status}/>
        <span className="muted">{j.completed_tasks}/{j.total_tasks} tasks</span>
        <span className="meter"><span style={{width: 100*j.completed_tasks/Math.max(1,j.total_tasks)+"%"}}/></span>
        <span className="muted text-right">{timeAgo(j.created_at)}</span>
      </button>)}
      {!jobs.length && <p className="px-5 pb-5 muted">Create a job or run the 100-task recovery demo to see progress here.</p>}
      {latestDemo && <div className="px-5 py-3 border-t flex justify-between gap-3 muted">
        <button onClick={() => onNavigate("jobs", latestDemo.id)}>Latest demo · {latestDemo.completed_tasks}/{latestDemo.total_tasks} tasks · {latestDemo.retried_tasks} retried</button>
        <a className="text-violet-300" href={api.reportUrl(latestDemo.id)}>Download report</a>
      </div>}
    </section>
    <section className="panel"><div className="section-title"><h2>Cluster events</h2></div>
      <div className="px-5 pb-3"><EventFeed events={feed} maxItems={10}/></div>
    </section>
  </div>;
}
