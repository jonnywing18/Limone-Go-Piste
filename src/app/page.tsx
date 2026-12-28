"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { setForcedDemo } from "@/lib/backend";

export default function LandingPage() {
  const router = useRouter();
  const { backend, group, goneMessage, startGroup, logEvent } = useSession();

  useEffect(() => {
    logEvent("landing_viewed");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function tryDemo() {
    setForcedDemo(true);
    logEvent("demo_opened");
    if (backend.mode !== "demo") {
      // Force-demo just flipped a flag read on next backend construction —
      // reloading picks it up cleanly rather than juggling two backends live.
      window.location.href = "/start?demo=1";
      return;
    }
    await startGroup({
      groupName: "Demo group",
      regionScope: "full",
      displayName: "You",
      ability: "intermediate",
      defaultRegion: "full",
      markerColor: "#FF7A29",
    });
    router.push("/map");
  }

  return (
    <main className="flex min-h-dvh flex-col justify-between px-6 pb-10 pt-16">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-accent">Limone Piemonte</p>
        <h1 className="mt-4 text-5xl font-black tracking-tight">
          Go<span className="text-accent">Piste</span>
        </h1>
        <p className="mt-3 max-w-xs text-balance text-lg text-snow-muted">
          Find your friends. Meet on the mountain.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {goneMessage && <p role="status" className="rounded-lg bg-surface-raised p-3 text-center text-sm">{goneMessage}</p>}
        {group && backend.mode === "connected" && (
          <Button size="lg" className="w-full justify-center" onClick={() => router.push("/map")}>
            Back to {group.name}
          </Button>
        )}
        <Button size="lg" className="w-full justify-center" onClick={() => router.push("/start")}>
          Start a ski group
        </Button>
        <Button size="lg" variant="secondary" className="w-full justify-center" onClick={() => router.push("/join")}>
          Join a ski group
        </Button>
        <Button size="lg" variant="ghost" className="w-full justify-center" onClick={tryDemo}>
          Try the demo
        </Button>

        <p className="mt-4 text-center text-xs leading-relaxed text-snow-faint">
          Your location is shared only with your group, and you can stop at any time. No account or password needed.{" "}
          <a href="/settings" className="underline underline-offset-2">
            Privacy details
          </a>
          .
        </p>
      </div>
    </main>
  );
}
