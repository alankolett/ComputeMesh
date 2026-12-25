import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

export const CopyButton: React.FC<{ value: string; label?: string; className?: string }> = ({
  value,
  label,
  className = "",
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked in non-https context
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label || "value"}`}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-100 ${className}`}
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : label}
    </button>
  );
};
