import React, { useEffect, useState } from "react";
import { Blocks, Database, Link2 } from "lucide-react";
import type { BlockchainTx } from "../types";
import { api } from "../lib/api";
import { MetricCard } from "../components/MetricCard";
import { StatusBadge } from "../components/StatusBadge";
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
    <div className="space-y-5">
      <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs text-amber-200">
        <strong>Simulated Credits Notice:</strong> Credits stored in{" "}
        <span className="font-mono">ComputeMeshRegistry.sol</span> are integer accounting units for a local Hardhat
        prototype — <strong>not</strong> a cryptocurrency, token sale, or payment system.
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Network Status"
          value={status.connected ? "ONLINE" : "OFFLINE"}
          sublabel={`${String(status.network || "hardhat-local")} · chain ${String(status.chain_id || 31337)}`}
          accent={status.connected ? "emerald" : "rose"}
          icon={<Link2 className="h-4 w-4" />}
        />
        <MetricCard
          label="On-Chain Block"
          value={String(status.block_number ?? "—")}
          sublabel={status.contract_address ? shortHash(String(status.contract_address), 8, 6) : "not deployed"}
          accent="sky"
          icon={<Blocks className="h-4 w-4" />}
        />
        <MetricCard
          label="Immutable Jobs Recorded"
          value={String(status.on_chain_jobs_recorded ?? txs.length)}
          sublabel="duplicate jobId reverts on-chain"
          accent="emerald"
        />
        <MetricCard
          label="Simulated Credits Total"
          value={String(status.on_chain_simulated_credits ?? 0)}
          sublabel="on-chain cumulative counter"
          accent="default"
        />
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-borderc px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Recorded Completion Transactions ({txs.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-borderc bg-[#0b0f15] font-mono text-[10px] uppercase text-slate-500">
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
            <tbody className="divide-y divide-borderc/60 font-mono text-[11px]">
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
                    className="cursor-pointer hover:bg-elevated/50"
                  >
                    <td className="px-4 py-2.5 text-sky-400">{shortHash(tx.tx_hash, 10, 8)}</td>
                    <td className="px-4 py-2.5 text-slate-300">{shortHash(tx.job_id, 8, 4)}</td>
                    <td className="px-4 py-2.5 text-slate-400">
                      #{tx.block_number ?? "—"} · {tx.gas_used?.toLocaleString() ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-emerald-400">{shortHash(tx.output_hash, 10, 6)}</td>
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
              Compact, immutable proof queried live from <span className="font-mono">ComputeMeshRegistry.getJobRecord()</span>.
            </p>
            <pre className="overflow-x-auto rounded border border-borderc bg-[#0b0f15] p-3 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(inspected.on_chain, null, 2)}
            </pre>
          </div>
          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-2 text-sky-400">
              <Database className="h-4 w-4" />
              <h3 className="text-sm font-semibold">Off-Chain Execution Data (PostgreSQL)</h3>
            </div>
            <p className="mb-3 text-[11px] text-slate-400">
              Heavy metadata, task chunks, image previews, retries, and failure logs remain strictly off-chain.
            </p>
            <pre className="overflow-x-auto rounded border border-borderc bg-[#0b0f15] p-3 font-mono text-[11px] text-slate-300">
              {JSON.stringify(inspected.off_chain, null, 2)}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
};
