"use client";

import { useEffect, useState } from "react";
import { BottomNav } from "@/components/nav/BottomNav";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { formatAltitude, formatDistance, formatSpeed } from "@/lib/units/format";
import type { ActivitySummaryRow } from "@/lib/backend/types";

export default function StatsPage() {
  const { statsSnapshot, trackingActive, startTracking, addManualRun, addManualLift, loadLeaderboard, units, userId } = useSession();
  const [leaderboard, setLeaderboard] = useState<ActivitySummaryRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadLeaderboard().then((rows) => {
      if (!cancelled) setLeaderboard(rows);
    });
    const interval = setInterval(() => loadLeaderboard().then((rows) => !cancelled && setLeaderboard(rows)), 10_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loadLeaderboard]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <h1 className="text-xl font-bold">Live Stats</h1>

      {!trackingActive ? (
        <div className="rounded-lg border border-border-strong bg-surface-raised p-4 text-center">
          <p className="text-sm text-snow-muted">Tracking isn&apos;t running yet.</p>
          <Button className="mt-3" onClick={startTracking}>
            Start tracking
          </Button>
        </div>
      ) : (
        <section className="grid grid-cols-2 gap-3">
          <Stat label="Speed" value={statsSnapshot.currentSpeedKmh != null ? formatSpeed(statsSnapshot.currentSpeedKmh, units) : "—"} />
          <Stat label="Altitude" value={statsSnapshot.currentAltitudeMetres != null ? formatAltitude(statsSnapshot.currentAltitudeMetres, units) : "—"} />
          <Stat label="Distance" value={formatDistance(statsSnapshot.distanceMetres, units)} />
          <Stat label="Vertical descent" value={formatAltitude(statsSnapshot.verticalDescentMetres, units)} />
          <Stat label="Top speed" value={formatSpeed(statsSnapshot.topSpeedKmh, units)} />
          <Stat label="Moving time" value={`${Math.round(statsSnapshot.movingSeconds / 60)} min`} />
        </section>
      )}

      {trackingActive && (
        <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">
              Estimated runs: {statsSnapshot.estimatedRuns} · lifts: {statsSnapshot.estimatedLifts}
            </p>
            <span className="rounded-full bg-surface-overlay px-2 py-0.5 text-[10px] uppercase text-snow-muted">
              {statsSnapshot.classificationConfidence} confidence
            </span>
          </div>
          <p className="mt-1 text-xs text-snow-muted">
            Automatic run/lift counting is an estimate — nudge it if it looks off.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="md" variant="secondary" onClick={addManualRun}>
              + Add run
            </Button>
            <Button size="md" variant="secondary" onClick={addManualLift}>
              + Add lift
            </Button>
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-snow-muted">Group leaderboard</h2>
        <p className="mb-2 text-xs text-snow-faint">
          Ski responsibly — top speed is for fun, not a target. Always ski within your ability and local signage.
        </p>
        <ol className="flex flex-col gap-2">
          {leaderboard.map((row, i) => (
            <li
              key={row.id}
              className={`flex items-center gap-3 rounded-lg border p-3 ${
                row.userId === userId ? "border-accent bg-accent/10" : "border-border-strong bg-surface-raised"
              }`}
            >
              <span className="w-5 text-center text-sm font-bold text-snow-muted">{i + 1}</span>
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-base"
                style={{ backgroundColor: row.markerColor }}
              >
                {row.displayName.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1">
                <p className="font-semibold">{row.displayName}</p>
                <p className="text-xs text-snow-muted">
                  {formatDistance(row.verticalDescentMetres, units)} vertical · {formatDistance(row.distanceMetres, units)} ·{" "}
                  {row.topSpeedKmh != null ? formatSpeed(row.topSpeedKmh, units) : "—"} top speed
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <BottomNav />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border-strong bg-surface-raised p-3">
      <p className="text-xs text-snow-muted">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}
