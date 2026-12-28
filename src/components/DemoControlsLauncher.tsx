"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";

/** Discrete developer/demo entry point per the brief: visible only with ?demoControls=true. */
export function DemoControlsLauncher() {
  const params = useSearchParams();
  if (params.get("demoControls") !== "true") return null;

  return (
    <Link
      href="/demo"
      className="fixed bottom-24 left-3 z-50 rounded-full bg-surface-overlay/95 px-3 py-2 text-xs font-semibold text-snow shadow-lg"
    >
      Demo controls
    </Link>
  );
}
