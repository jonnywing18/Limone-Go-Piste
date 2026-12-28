"use client";

import { useEffect, useRef, useState } from "react";
import type { MemberLocation } from "@/types";

const HOLD_MS = 1200;

/** Black, touch-proof screen that keeps sharing going while the phone is in a pocket. */
export function PocketMode({ onExit, held, sharing, self }: { onExit: () => void; held: boolean; sharing: boolean; self: MemberLocation | null }) {
  const [holding, setHolding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => { clearInterval(t); if (timer.current) clearTimeout(timer.current); }; }, []);
  const age = self ? Math.max(0, Math.round((now - self.updatedAtMs) / 1000)) : null;

  function press() { setHolding(true); timer.current = setTimeout(onExit, HOLD_MS); }
  function release() { setHolding(false); if (timer.current) clearTimeout(timer.current); }

  return (
    <div role="dialog" aria-label="Pocket mode" className="fixed inset-0 z-[100] flex select-none flex-col items-center justify-between bg-black px-8 pb-16 pt-24 text-center" style={{ touchAction: "none" }} onContextMenu={(e) => e.preventDefault()}>
      <div>
        <p className="text-sm text-neutral-500">{sharing ? "Sharing your position" : "Not sharing your position"}</p>
        <p className="mt-2 text-xs text-neutral-600">{age == null ? "Waiting for GPS" : age < 40 ? "GPS is live" : `Last GPS reading ${Math.round(age / 60) || 1} min ago`}</p>
        {!held && <p className="mt-6 text-sm text-amber-500">Your phone may still lock itself. Set Auto-Lock to Never while you ski, and turn off Low Power Mode.</p>}
      </div>
      <button type="button" onPointerDown={press} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) press(); }} onKeyUp={release}
        className={`h-32 w-32 rounded-full border text-sm transition-colors duration-1000 ${holding ? "border-neutral-300 bg-neutral-700 text-white" : "border-neutral-800 text-neutral-500"}`}>
        Hold to unlock
      </button>
    </div>
  );
}
