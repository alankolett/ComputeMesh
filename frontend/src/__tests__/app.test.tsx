import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StatusBadge } from "../components/StatusBadge";
import { MetricCard } from "../components/MetricCard";
import { timeAgo } from "../lib/format";
import { App } from "../App";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/api/jobs")) return { ok: true, json: async () => [] };
      if (url.includes("/api/dashboard/overview")) {
        return {
          ok: true,
          json: async () => ({
            metrics: {
              total_workers: 5,
              online_workers: 5,
              degraded_workers: 0,
              offline_workers: 0,
              total_jobs: 1,
              active_jobs: 0,
              completed_jobs: 1,
              total_tasks: 100,
              completed_tasks: 100,
              running_tasks: 0,
              queued_tasks: 0,
              failed_tasks: 0,
              retried_tasks: 2,
              simulated_credits: 1200,
              verified_count: 10,
              mismatch_count: 0,
              duplicate_rejected: 0,
              on_chain_records: 1,
              avg_task_ms: 42.3,
            },
            workers: [],
            recent_jobs: [],
            recent_failures: [],
            queue: { backend: "redis+rq", connected: true, queued_count: 0 },
            blockchain: { connected: true, contract_address: "0x1234567890abcdef" },
            aws_lambda: { enabled: false, configured: false },
            recent_events: [],
          }),
        };
      }
      if (url.includes("/api/blockchain/status")) {
        return {
          ok: true,
          json: async () => ({
            enabled: true,
            connected: true,
            network: "hardhat-local",
            chain_id: 31337,
            contract_address: "0x1234567890abcdef",
            block_number: 2,
            on_chain_jobs_recorded: 1,
            on_chain_simulated_credits: 1200,
          }),
        };
      }
      if (url.includes("/api/blockchain/transactions")) {
        return { ok: true, json: async () => [] };
      }
      return { ok: true, json: async () => null };
    })
  );
});

describe("ComputeMesh UI components", () => {
  it("reads timestamps from SQLite as UTC", () => {
    const now = new Date().toISOString();
    expect(timeAgo(now.slice(0, -1))).toBe("just now");
  });

  it("opens a valid default job from the overview", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("New job"));
    const submit = await screen.findByRole("button", { name: "Enqueue Job" });
    expect(submit.closest("form")?.checkValidity()).toBe(true);
  });

  it("renders StatusBadge with normalized text", () => {
    render(<StatusBadge status="reverified_match" />);
    expect(screen.getByText(/reverified match/i)).toBeInTheDocument();
  });

  it("renders MetricCard value and sublabel", () => {
    render(<MetricCard label="Workers Online" value="5/5" sublabel="healthy" />);
    expect(screen.getByText("5/5")).toBeInTheDocument();
    expect(screen.getByText("healthy")).toBeInTheDocument();
  });

  it("renders all 8 navigation pages in Sidebar", async () => {
    render(<App />);
    expect(screen.getAllByText("Overview").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Live Topology")).toBeInTheDocument();
    expect(screen.getByText("Job Explorer")).toBeInTheDocument();
    expect(screen.getByText("Task Details")).toBeInTheDocument();
    expect(screen.getByText("Failure Lab")).toBeInTheDocument();
    expect(screen.getByText("Verification")).toBeInTheDocument();
    expect(screen.getByText("Blockchain Ledger")).toBeInTheDocument();
    expect(screen.getByText("Benchmarks")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Blockchain Ledger"));
    expect(await screen.findByText(/Simulated Credits Only/i)).toBeInTheDocument();
  });
});
