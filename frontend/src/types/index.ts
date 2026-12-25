export type PageKey =
  | "overview"
  | "topology"
  | "jobs"
  | "tasks"
  | "failures"
  | "verification"
  | "blockchain"
  | "benchmarks";

export interface Worker {
  id: string;
  name: string;
  hostname: string;
  status: string;
  concurrency: number;
  active_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  cpu_percent: number;
  memory_mb: number;
  simulated_disconnect: boolean;
  fault_injection_mode: string | null;
  supported_tasks: string[];
  capabilities: Record<string, unknown>;
  last_heartbeat_at: string;
  registered_at: string;
  disconnected_at: string | null;
  updated_at: string;
}

export interface Job {
  id: string;
  title: string;
  description: string;
  task_type: string;
  status: string;
  total_tasks: number;
  chunk_size: number;
  queued_tasks: number;
  running_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  retried_tasks: number;
  verification_sample_rate: number;
  verified_tasks: number;
  mismatch_count: number;
  queue_backend: string;
  image_width: number;
  image_height: number;
  parameters: Record<string, unknown>;
  seed: string;
  final_output_hash: string | null;
  simulated_credits: number;
  is_demo: boolean;
  demo_state: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  job_id: string;
  task_index: number;
  chunk_index: number;
  task_type: string;
  status: string;
  assigned_worker_id: string | null;
  rq_job_id: string | null;
  attempt_count: number;
  max_retries: number;
  requires_verification: boolean;
  verification_status: string;
  canonical_hash: string | null;
  execution_duration_ms: number | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface TaskResult {
  id: string;
  task_id: string;
  job_id: string;
  worker_id: string | null;
  worker_name: string;
  submission_role: string;
  status: string;
  attempt_number: number;
  output_hash: string;
  execution_duration_ms: number;
  output_size_bytes: number;
  preview_png_b64: string | null;
  output_metadata: Record<string, unknown>;
  was_tampered: boolean;
  submitted_at: string;
}

export interface FailureEvent {
  id: string;
  worker_id: string | null;
  worker_name: string | null;
  job_id: string | null;
  task_id: string | null;
  event_type: string;
  severity: string;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface VerificationRecord {
  id: string;
  job_id: string;
  task_id: string;
  primary_worker_id: string | null;
  primary_worker_name: string;
  primary_hash: string;
  verifier_worker_id: string | null;
  verifier_worker_name: string | null;
  verifier_hash: string | null;
  reverifier_worker_name: string | null;
  reverifier_hash: string | null;
  status: string;
  hash_match: boolean | null;
  tamper_injected: boolean;
  notes: string | null;
  created_at: string;
  verified_at: string | null;
}

export interface BlockchainTx {
  id: string;
  job_id: string;
  tx_hash: string;
  contract_address: string;
  network_name: string;
  chain_id: number;
  block_number: number | null;
  gas_used: number | null;
  output_hash: string;
  task_count: number;
  verified_count: number;
  simulated_credits: number;
  status: string;
  on_chain_timestamp: number | null;
  recorded_by: string | null;
  event_data: Record<string, unknown>;
  created_at: string;
}

export interface BenchmarkRun {
  id: string;
  label: string;
  job_id: string | null;
  task_type: string;
  total_tasks: number;
  worker_count: number;
  total_duration_ms: number;
  avg_task_ms: number;
  p50_task_ms: number;
  p95_task_ms: number;
  throughput_tasks_per_sec: number;
  retries_recovered: number;
  failure_injected: boolean;
  metrics: {
    worker_distribution?: Record<string, number>;
    verified_tasks?: number;
  };
  created_at: string;
}

export interface LiveEvent {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export interface DashboardOverview {
  metrics: {
    total_workers: number;
    online_workers: number;
    degraded_workers: number;
    offline_workers: number;
    total_jobs: number;
    active_jobs: number;
    completed_jobs: number;
    total_tasks: number;
    completed_tasks: number;
    running_tasks: number;
    queued_tasks: number;
    failed_tasks: number;
    retried_tasks: number;
    simulated_credits: number;
    verified_count: number;
    mismatch_count: number;
    duplicate_rejected: number;
    on_chain_records: number;
    avg_task_ms: number;
  };
  workers: Worker[];
  recent_jobs: Job[];
  recent_failures: FailureEvent[];
  queue: Record<string, unknown>;
  blockchain: Record<string, unknown>;
  aws_lambda: Record<string, unknown>;
  recent_events: LiveEvent[];
}
