import { demoBackend } from "@/lib/backend/demoBackend";
import { serverBackend } from "@/lib/backend/serverBackend";
import type { SkiBackend } from "@/lib/backend/types";

const FORCE_DEMO_KEY = "get-piste:force-demo";

export function isForcedDemo(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("demo") === "true") return true;
  try { return window.localStorage.getItem(FORCE_DEMO_KEY) === "true"; } catch { return false; }
}

export function setForcedDemo(forced: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (forced) window.localStorage.setItem(FORCE_DEMO_KEY, "true");
    else window.localStorage.removeItem(FORCE_DEMO_KEY);
  } catch { /* private browsing */ }
}

/** Real groups by default; simulated skiers when someone picks the demo. */
export function getBackend(): SkiBackend {
  return isForcedDemo() ? demoBackend : serverBackend;
}

export type { SkiBackend } from "@/lib/backend/types";
