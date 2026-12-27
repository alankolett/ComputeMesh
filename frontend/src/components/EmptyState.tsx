import React from "react";

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="panel flex flex-col items-center justify-center px-6 py-14 text-center">
    {icon && (
      <div className="mb-3 rounded-[5px] border border-[#232327] bg-[#141417] p-2.5 text-zinc-400">{icon}</div>
    )}
    <h3 className="text-[13px] font-medium text-zinc-200">{title}</h3>
    <p className="mt-1 max-w-md text-xs text-zinc-500">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
