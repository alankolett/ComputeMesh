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
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 transition-colors hover:bg-[#1c1c21] hover:text-zinc-200 ${className}`}
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : label}
    </button>
  );
};
