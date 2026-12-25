import React, { useEffect, useState } from "react";
import { ArrowRight, Blocks, Database, Link2 } from "lucide-react";
import type { BlockchainTx } from "../types";
import { api } from "../lib/api";
import { MetricCard } from "../components/MetricCard";
import { StatusBadge } from "../components/StatusBadge";
import { CopyButton } from "../components/CopyButton";
import { formatDateTime, shortHash } from "../lib/format";

export const BlockchainPage: React.FC = () => {
  const [status, setStatus] = useState<Record<string, unknown>>({});
  const [txs, setTxs] = useState<BlockchainTx[]>([]);
  const [inspected, setInspected] = useState<{
    off_chain: Record<string, unknown>;
    on_chain: Record<string, unknown>;
  } | null>(null);

  const load = async () => {
    try {
      const [st, list] = await Promise.all([api.blockchainStatus(), api.blockchainTxs()]);
      setStatus(st || {});
      const safeList = Array.isArray(list) ? list : [];
      setTxs(safeList);
      if (safeList.length > 0 && !inspected) {
        api.blockchainInspectJob(safeList[0].job_id).then(setInspected).catch(() => {});
      }
    } catch {
      // ignore transient network errors
    }
  };

  useEffect(() => {
    load();
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="animate-view space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] px-4 py-3 text-xs text-amber-200/95">
        <div>
          <strong>Simulated Credits Only:</strong> Values recorded in{" "}
          <span className="font-mono text-amber-100">ComputeMeshRegistry.sol</span> are prototype integer accounting
          units — <strong>not</strong> cryptocurrency or real payments.
        </div>
        {status.contract_address ? (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-black/30 px-2.5 py-1 font-mono text-[10.5px] text-slate-200">
            <span>{shortHash(String(status.contract_address), 10, 6)}</span>
            <CopyButton value={String(status.contract_address)} />
          </div>
        ) : null}
      </div>

      {/* Visual Merkle Bridge Strip */}
      <section className="panel p-4">
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-11">
          <div className="panel-elevated flex items-center gap-3 p-3 md:col-span-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-100">Off-Chain Execution Store</div>
              <div className="font-mono text-[10px] text-slate-400">PostgreSQL · Tasks, PNG previews, retries</div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-1 text-center md:col-span-3">
            <div className="flex w-full items-center gap-2">
              <span className="h-[1px] flex-1 bg-gradient-to-r from-sky-500/50 to-emerald-400/70" />
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
                SHA-256 PROOF <ArrowRight className="h-2.5 w-2.5" />
              </span>
              <span className="h-[1px] flex-1 bg-gradient-to-r from-emerald-400/70 to-emerald-400/20" />
            </div>
            <span className="font-mono text-[9.5px] text-slate-500">
              Duplicate jobId reverts on-chain
            </span>
          </div>

          <div className="panel-elevated flex items-center gap-3 p-3 md:col-span-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <Blocks className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-100">On-Chain Audit Registry</div>
              <div className="font-mono text-[10px] text-slate-400">Solidity 0.8.24 · Hash, count, timestamp</div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Network Status"
          value={status.connected ? "ONLINE" : "OFFLINE"}
          sublabel={`${String(status.network || "hardhat-local")} · chain ${String(status.chain_id || 31337)}`}
          accent={status.connected ? "emerald" : "rose"}
          icon={<Link2 className="h-3.5 w-3.5" />}
        />
        <MetricCard
          label="On-Chain Block"
          value={String(status.block_number ?? "—")}
          sublabel={status.contract_address ? shortHash(String(status.contract_address), 8, 6) : "not deployed"}
          accent="sky"
          icon={<Blocks className="h-3.5 w-3.5" />}
        />
        <MetricCard
          label="Jobs Recorded"
          value={String(status.on_chain_jobs_recorded ?? txs.length)}
          sublabel="immutable & replay-protected"
          accent="emerald"
        />
        <MetricCard
          label="Simulated Credits"
          value={String(status.on_chain_simulated_credits ?? 0)}
          sublabel="on-chain cumulative counter"
        />
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-white/[0.06] px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Confirmed Ledger Transactions ({txs.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] bg-black/25 font-mono text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Tx Hash</th>
                <th className="px-4 py-2.5">Job ID</th>
                <th className="px-4 py-2.5">Block / Gas</th>
                <th className="px-4 py-2.5">Output Hash</th>
                <th className="px-4 py-2.5">Sim Credits</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono text-[11px]">
              {txs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center font-sans text-slate-500">
                    No blockchain records yet. Complete a job or run the flagship demo to commit an immutable record.
                  </td>
                </tr>
              ) : (
                txs.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => api.blockchainInspectJob(tx.job_id).then(setInspected)}
                    className="cursor-pointer transition-colors hover:bg-white/[0.035]"
                  >
                    <td className="px-4 py-2.5 text-sky-400">
                      <span className="inline-flex items-center gap-1">
                        {shortHash(tx.tx_hash, 10, 8)}
                        <CopyButton value={tx.tx_hash} />
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{shortHash(tx.job_id, 8, 4)}</td>
                    <td className="px-4 py-2.5 text-slate-400">
                      #{tx.block_number ?? "—"} · {tx.gas_used?.toLocaleString() ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-emerald-400">
                      <span className="inline-flex items-center gap-1">
                        {shortHash(tx.output_hash, 10, 6)}
                        <CopyButton value={tx.output_hash} />
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-100">{tx.simulated_credits}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[10px] text-slate-500">
                      {formatDateTime(tx.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {inspected && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-2 text-emerald-400">
              <Blocks className="h-4 w-4" />
              <h3 className="text-sm font-semibold">On-Chain Audit Record (Smart Contract)</h3>
            </div>
            <p className="mb-3 text-[11px] text-slate-400">
              Queried live from <span className="font-mono">ComputeMeshRegistry.getJobRecord()</span>.
            </p>
            <pre className="overflow-x-auto rounded-lg border border-white/[0.06] bg-black/35 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
              {JSON.stringify(inspected.on_chain, null, 2)}
            </pre>
          </div>
          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-2 text-sky-400">
              <Database className="h-4 w-4" />
              <h3 className="text-sm font-semibold">Off-Chain Execution Data (PostgreSQL)</h3>
            </div>
            <p className="mb-3 text-[11px] text-slate-400">
              Heavy metadata, task chunks, image previews, retries, and failure logs stay strictly off-chain.
            </p>
            <pre className="overflow-x-auto rounded-lg border border-white/[0.06] bg-black/35 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
              {JSON.stringify(inspected.off_chain, null, 2)}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
};
