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
  const [error, setError] = useState<string | null>(null);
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
      setError(null);
      if (safeList.length > 0 && !inspected) {
        api.blockchainInspectJob(safeList[0].job_id).then(setInspected).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    load();
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="animate-view space-y-5">
      {error && (
        <div className="rounded-[5px] border border-red-900/60 bg-red-950/30 px-4 py-2 font-mono text-[11px] text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-amber-900/50 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200/90">
        <div>
          <strong className="font-medium text-amber-200">Simulated credits only:</strong> Values in{" "}
          <span className="font-mono text-amber-100">ComputeMeshRegistry.sol</span> are prototype integer accounting
          units — not cryptocurrency or real payments.
        </div>
        {status.contract_address ? (
          <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2e2e33] bg-[#09090b] px-2.5 py-1 font-mono text-[10.5px] text-zinc-200">
            <span>{shortHash(String(status.contract_address), 10, 6)}</span>
            <CopyButton value={String(status.contract_address)} />
          </div>
        ) : null}
      </div>

      {/* Flat proof bridge strip */}
      <section className="panel p-4">
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-11">
          <div className="panel-elevated flex items-center gap-3 p-3 md:col-span-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#2e2e33] bg-[#0f0f12] text-zinc-300">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-100">Off-chain execution store</div>
              <div className="font-mono text-[10px] text-zinc-500">PostgreSQL · tasks, previews, retries</div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-1 text-center md:col-span-3">
            <div className="flex w-full items-center gap-2">
              <span className="h-[1px] flex-1 bg-[#2e2e33]" />
              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#2e2e33] bg-[#141417] px-2.5 py-0.5 font-mono text-[9.5px] text-zinc-200">
                SHA-256 PROOF <ArrowRight className="h-2.5 w-2.5" />
              </span>
              <span className="h-[1px] flex-1 bg-[#2e2e33]" />
            </div>
            <span className="font-mono text-[9.5px] text-zinc-500">duplicate jobId reverts on-chain</span>
          </div>

          <div className="panel-elevated flex items-center gap-3 p-3 md:col-span-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#2e2e33] bg-[#0f0f12] text-emerald-400">
              <Blocks className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-100">On-chain audit registry</div>
              <div className="font-mono text-[10px] text-zinc-500">Solidity 0.8.24 · hash, count, timestamp</div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Network status"
          value={status.connected ? "ONLINE" : "OFFLINE"}
          sublabel={`${String(status.network || "hardhat-local")} · chain ${String(status.chain_id || 31337)}`}
          accent={status.connected ? "emerald" : "rose"}
          icon={<Link2 className="h-3.5 w-3.5" />}
        />
        <MetricCard
          label="On-chain block"
          value={String(status.block_number ?? "—")}
          sublabel={status.contract_address ? shortHash(String(status.contract_address), 8, 6) : "not deployed"}
          icon={<Blocks className="h-3.5 w-3.5" />}
        />
        <MetricCard
          label="Jobs recorded"
          value={String(status.on_chain_jobs_recorded ?? txs.length)}
          sublabel="immutable & replay-protected"
        />
        <MetricCard
          label="Simulated credits"
          value={String(status.on_chain_simulated_credits ?? 0)}
          sublabel="on-chain cumulative counter"
        />
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-[#232327] px-4 py-2.5">
          <h2 className="text-[12px] font-medium text-zinc-200">Confirmed ledger transactions ({txs.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#232327] bg-[#141417] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Tx hash</th>
                <th className="px-4 py-2 font-medium">Job ID</th>
                <th className="px-4 py-2 font-medium">Block / gas</th>
                <th className="px-4 py-2 font-medium">Output hash</th>
                <th className="px-4 py-2 font-medium">Sim credits</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-right font-medium">Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b1b1f] font-mono text-[11px]">
              {txs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center font-mono text-[11px] text-zinc-500">
                    No blockchain records yet. Complete a job or run the flagship demo to commit an immutable record.
                  </td>
                </tr>
              ) : (
                txs.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => api.blockchainInspectJob(tx.job_id).then(setInspected).catch(() => {})}
                    className="cursor-pointer transition-colors hover:bg-[#141417]"
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-200">
                      <span className="inline-flex items-center gap-1">
                        {shortHash(tx.tx_hash, 10, 8)}
                        <CopyButton value={tx.tx_hash} />
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">{shortHash(tx.job_id, 8, 4)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-400">
                      #{tx.block_number ?? "—"} · {tx.gas_used?.toLocaleString() ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-300">
                      <span className="inline-flex items-center gap-1">
                        {shortHash(tx.output_hash, 10, 6)}
                        <CopyButton value={tx.output_hash} />
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-200">{tx.simulated_credits}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[10px] text-zinc-500">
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
            <div className="mb-2 flex items-center gap-2 text-zinc-100">
              <Blocks className="h-3.5 w-3.5 text-emerald-400" />
              <h3 className="text-[12px] font-medium">On-chain audit record (smart contract)</h3>
            </div>
            <p className="mb-3 text-[11px] text-zinc-500">
              Queried live from <span className="font-mono text-zinc-300">ComputeMeshRegistry.getJobRecord()</span>.
            </p>
            <pre className="overflow-x-auto rounded-[5px] border border-[#232327] bg-[#09090b] p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
              {JSON.stringify(inspected.on_chain, null, 2)}
            </pre>
          </div>
          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-2 text-zinc-100">
              <Database className="h-3.5 w-3.5 text-zinc-400" />
              <h3 className="text-[12px] font-medium">Off-chain execution data (PostgreSQL)</h3>
            </div>
            <p className="mb-3 text-[11px] text-zinc-500">
              Heavy metadata, task chunks, image previews, retries, and failure logs stay strictly off-chain.
            </p>
            <pre className="overflow-x-auto rounded-[5px] border border-[#232327] bg-[#09090b] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
              {JSON.stringify(inspected.off_chain, null, 2)}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
};
