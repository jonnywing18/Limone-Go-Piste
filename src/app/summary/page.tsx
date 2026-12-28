"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { formatAltitude, formatDistance, formatSpeed } from "@/lib/units/format";

export default function SummaryPage() {
  const router = useRouter();
  const { statsSnapshot, units } = useSession();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="text-center">
        <p className="text-sm uppercase tracking-wide text-accent">Day complete</p>
        <h1 className="mt-1 text-2xl font-bold">Nice skiing!</h1>
      </div>

      <section className="grid grid-cols-2 gap-3">
        <Stat label="Distance" value={formatDistance(statsSnapshot.distanceMetres, units)} />
        <Stat label="Vertical descent" value={formatAltitude(statsSnapshot.verticalDescentMetres, units)} />
        <Stat label="Skiing time" value={`${Math.round(statsSnapshot.movingSeconds / 60)} min`} />
        <Stat label="Highest altitude" value={statsSnapshot.highestAltitudeMetres != null ? formatAltitude(statsSnapshot.highestAltitudeMetres, units) : "—"} />
        <Stat label="Top speed" value={formatSpeed(statsSnapshot.topSpeedKmh, units)} />
        <Stat label="Runs / lifts" value={`${statsSnapshot.estimatedRuns} / ${statsSnapshot.estimatedLifts}`} />
      </section>

      <p className="text-center text-xs text-snow-faint">
        Run and lift counts are estimated from your movement pattern, not verified against resort systems.
      </p>

      <div className="flex flex-col gap-2">
        <Button onClick={() => router.push("/stats")}>See group leaderboard</Button>
        <Button variant="secondary" onClick={() => router.push("/feedback?screen=summary")}>
          Give feedback
        </Button>
        <Button variant="ghost" onClick={() => router.push("/map")}>
          Back to map
        </Button>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border-strong bg-surface-raised p-3 text-center">
      <p className="text-xs text-snow-muted">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </div>
  );
}
