"use client";

import { useEffect, useState } from "react";

/** Holds the screen on while `active`. Browsers drop the hold when the app leaves the screen, so take it again on return. */
export function useKeepAwake(active: boolean): { held: boolean; supported: boolean } {
  const [held, setHeld] = useState(false);
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    if (!("wakeLock" in navigator)) { queueMicrotask(() => setSupported(false)); return; }
    if (!active) return;
    let lock: WakeLockSentinel | null = null, done = false;
    const take = async () => {
      if (done || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (done) { void next.release(); return; }
        lock = next;
        setHeld(true);
        next.addEventListener("release", () => setHeld(false));
      } catch { setHeld(false); /* low-power mode refuses; try again on the next tap or return */ }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    document.addEventListener("click", take);
    return () => { done = true; document.removeEventListener("visibilitychange", take); document.removeEventListener("click", take); void lock?.release().catch(() => {}); setHeld(false); };
  }, [active]);
  return { held, supported };
}
