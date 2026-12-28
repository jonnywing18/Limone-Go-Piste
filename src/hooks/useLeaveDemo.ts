"use client";

import { useEffect } from "react";
import { isForcedDemo, setForcedDemo } from "@/lib/backend";

/** Real start and join screens must never run against the simulator left over from an earlier demo. */
export function useLeaveDemo(active = true) {
  useEffect(() => {
    if (!active || !isForcedDemo()) return;
    setForcedDemo(false);
    window.location.replace(window.location.pathname);
  }, [active]);
}
