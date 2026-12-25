import React from "react";

interface MetricCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "default" | "sky" | "emerald" | "amber" | "rose";
  icon?: React.ReactNode;
}

const ACCENT_TEXT: Record<string, string> = {
  default: "text-slate-100",
  sky: "text-sky-400",
  emerald: "text-emerald-400",
  amber: "text-amber-400",
  rose: "text-rose-400",
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  sublabel,
  accent = "default",
  icon,
}) => (
  <div className="panel flex flex-col justify-between p-4 transition-colors hover:border-borderStrong">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</span>
      {icon && <span className="text-slate-500">{icon}</span>}
    </div>
    <div className={`mt-2.5 font-mono text-2xl font-semibold tabular-nums tracking-tight ${ACCENT_TEXT[accent]}`}>
      {value}
    </div>
    {sublabel && <div className="mt-1 text-xs text-slate-500">{sublabel}</div>}
  </div>
);
