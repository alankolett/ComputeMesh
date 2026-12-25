import React from "react";

interface MetricCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "default" | "sky" | "emerald" | "amber" | "rose";
  icon?: React.ReactNode;
  barPercent?: number;
}

const ACCENT_TEXT: Record<string, string> = {
  default: "text-zinc-100",
  sky: "text-zinc-100",
  emerald: "text-zinc-100",
  amber: "text-amber-400",
  rose: "text-red-400",
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  sublabel,
  accent = "default",
}) => (
  <div className="panel px-4 py-3.5">
    <div className="text-[11px] font-medium text-zinc-500">{label}</div>
    <div className={`kpi-value mt-1.5 text-2xl font-medium leading-none ${ACCENT_TEXT[accent]}`}>
      {value}
    </div>
    {sublabel && <div className="mt-1.5 truncate font-mono text-[10.5px] text-zinc-500">{sublabel}</div>}
  </div>
);
