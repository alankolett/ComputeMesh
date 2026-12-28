import type {
  BenchmarkRun,
  BlockchainTx,
  DashboardOverview,
  FailureEvent,
  Job,
  TaskItem,
  TaskResult,
  VerificationRecord,
  Worker,
} from "../types";

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (Array.isArray(body.detail)) {
        message = body.detail.map((issue: {loc: string[]; msg: string}) =>
          issue.loc.slice(1).join(".") + " — " + issue.msg).join(", ");
      } else if (body.detail) message = String(body.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  try {
    return await res.json() as T;
  } catch {
    throw new Error("Expected JSON from ComputeMesh. Check the API URL and proxy.");
  }
}

export const api = {
  overview: () => req<DashboardOverview>("/api/dashboard/overview"),
  workers: () => req<Worker[]>("/api/workers"),
  disconnectWorker: (workerId: string, durationSeconds: number | null, reason: string) =>
    req<Worker>(`/api/workers/${workerId}/simulate-disconnect`, {
      method: "POST",
      body: JSON.stringify({ duration_seconds: durationSeconds, reason }),
    }),
  reconnectWorker: (workerId: string) =>
    req<Worker>(`/api/workers/${workerId}/reconnect`, { method: "POST" }),

  jobs: (status?: string) => req<Job[]>(status ? `/api/jobs?status=${encodeURIComponent(status)}` : "/api/jobs"),
  createJob: (payload: {
    title: string;
    description?: string;
    task_type: string;
    total_tasks: number;
    chunk_size: number;
    verification_sample_rate: number;
    image_width?: number;
    image_height?: number;
  }) => req<Job>("/api/jobs", { method: "POST", body: JSON.stringify(payload) }),
  jobDetail: (jobId: string) =>
    req<{
      job: Job;
      tasks: TaskItem[];
      failure_events: FailureEvent[];
      verifications: VerificationRecord[];
      blockchain_tx: BlockchainTx | null;
    }>(`/api/jobs/${jobId}`),
  cancelJob: (jobId: string) => req<Job>(`/api/jobs/${jobId}/cancel`, { method: "POST" }),
  reportUrl: (jobId: string) => `${BASE}/api/jobs/${jobId}/report`,

  tasks: (params?: { job_id?: string; status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.job_id) qs.set("job_id", params.job_id);
    if (params?.status) qs.set("status", params.status);
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return req<TaskItem[]>(q ? `/api/tasks?${q}` : "/api/tasks");
  },
  taskDetail: (taskId: string) =>
    req<{
      task: TaskItem;
      assigned_worker_name: string | null;
      payload: Record<string, unknown>;
      results: TaskResult[];
      verifications: VerificationRecord[];
    }>(`/api/tasks/${taskId}`),

  failures: (eventType?: string) =>
    req<FailureEvent[]>(eventType ? `/api/failures?event_type=${encodeURIComponent(eventType)}` : "/api/failures"),

  verifications: (status?: string) =>
    req<{
      summary: { total: number; matched: number; reverified_match: number; mismatch: number; pending: number };
      records: VerificationRecord[];
    }>(status ? `/api/verification?status=${encodeURIComponent(status)}` : "/api/verification"),
  triggerVerification: (taskId: string, injectTamper: boolean) =>
    req<VerificationRecord>(`/api/verification/tasks/${taskId}/verify`, {
      method: "POST",
      body: JSON.stringify({ inject_tamper: injectTamper }),
    }),

  blockchainStatus: () => req<Record<string, unknown>>("/api/blockchain/status"),
  blockchainTxs: () => req<BlockchainTx[]>("/api/blockchain/transactions"),
  blockchainInspectJob: (jobId: string) =>
    req<{ off_chain: Record<string, unknown>; on_chain: Record<string, unknown> }>(`/api/blockchain/jobs/${jobId}`),

  runDemo: (payload?: { total_tasks?: number; task_type?: string; disconnect_after_tasks?: number }) =>
    req<Job>("/api/demo/run", { method: "POST", body: JSON.stringify(payload || {}) }),
  latestDemo: () => req<Job | null>("/api/demo/latest"),

  benchmarks: () => req<BenchmarkRun[]>("/api/benchmarks"),
  runBenchmark: (payload: { label: string; total_tasks: number; task_type: string }) =>
    req<Job>("/api/benchmarks/run", { method: "POST", body: JSON.stringify(payload) }),
};
