"use client";

import { useEffect, useState } from "react";
import { graphIndex } from "@/lib/routing/graphInstance";
import { readLocal, writeLocal } from "@/lib/storage/local";
import type { OpenState } from "@/lib/status/parse";

export interface ResortBoard { statuses: Record<string, OpenState>; fetchedAtMs: number; liftsOpen: number; liftsTotal: number; pistesOpen: number; pistesTotal: number }
export interface ResortStatusState { board: ResortBoard | null; loading: boolean }

const KEY = "gopiste:status", EVERY_MS = 5 * 60_000, USABLE_MS = 3 * 3600_000;
const usable = (b: ResortBoard | null) => (b && Date.now() - b.fetchedAtMs < USABLE_MS ? b : null);

/** The resort's open/closed board, applied to routing. Kept on the phone for patchy signal, dropped after three hours. */
export function useResortStatus(): ResortStatusState {
  const [state, setState] = useState<ResortStatusState>({ board: null, loading: true });
  useEffect(() => {
    let done = false;
    const apply = (board: ResortBoard | null, loading: boolean) => {
      if (done) return;
      graphIndex.setStatuses(board?.statuses ?? {});
      setState({ board, loading });
    };
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const r = await fetch("/api/status", { cache: "no-store", signal: AbortSignal.timeout(20_000) });
        const data = await r.json();
        if (data.available) { writeLocal(KEY, data); return apply(data, false); }
      } catch { /* fall through to the saved copy */ }
      apply(usable(readLocal<ResortBoard>(KEY)), false);
    };
    queueMicrotask(() => { apply(usable(readLocal<ResortBoard>(KEY)), true); void load(); });
    const timer = setInterval(load, EVERY_MS);
    document.addEventListener("visibilitychange", load);
    return () => { done = true; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, []);
  return state;
}
