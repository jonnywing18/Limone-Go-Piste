import clsx from "clsx";
import type { FreshnessState } from "@/types";

const CONFIG: Record<FreshnessState, { label: string; dot: string; symbol: string }> = {
  live: { label: "Live", dot: "bg-live", symbol: "●" },
  stale: { label: "Stale", dot: "bg-stale", symbol: "◐" },
  offline: { label: "Offline", dot: "bg-offline", symbol: "○" },
};

export function StatusPill({ state, className }: { state: FreshnessState; className?: string }) {
  const cfg = CONFIG[state];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full bg-surface-overlay px-2.5 py-1 text-xs font-medium text-snow-muted",
        className
      )}
    >
      <span aria-hidden className={clsx("h-2 w-2 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}
