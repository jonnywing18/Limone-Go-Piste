import { FRESHNESS_THRESHOLDS_SEC } from "@/lib/config/limits";
import type { FreshnessState } from "@/types";

export function freshnessState(updatedAtMs: number, nowMs: number = Date.now()): FreshnessState {
  const ageSec = (nowMs - updatedAtMs) / 1000;
  if (ageSec <= FRESHNESS_THRESHOLDS_SEC.liveMaxAgeSec) return "live";
  if (ageSec <= FRESHNESS_THRESHOLDS_SEC.staleMaxAgeSec) return "stale";
  return "offline";
}

/** Plain-language "last updated" text for friend cards and markers. */
export function describeLastUpdated(updatedAtMs: number, nowMs: number = Date.now()): string {
  const ageSec = Math.max(0, Math.round((nowMs - updatedAtMs) / 1000));
  if (ageSec < 10) return "just now";
  if (ageSec < 60) return `${ageSec}s ago`;
  const minutes = Math.round(ageSec / 60);
  if (minutes < 60) return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}
