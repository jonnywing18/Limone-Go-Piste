"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { pois, poiFeatureCollection } from "@/lib/data/snapshot";
import { formatEtaRange } from "@/lib/routing/eta";
import { formatAltitude, formatDistance } from "@/lib/units/format";
import type { RouteLevel } from "@/lib/routing/router";

const LEVELS: { id: RouteLevel; label: string; hint: string; color: string }[] = [
  { id: "easy", label: "Easy", hint: "Blue only", color: "#2E7DD1" },
  { id: "medium", label: "Medium", hint: "Up to red", color: "#D0342C" },
  { id: "hard", label: "Hard", hint: "Up to black", color: "#111318" },
];
const LEVEL_LABEL: Record<RouteLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

const DIFFICULTY_LABEL: Record<string, string> = { green: "Green", blue: "Blue", red: "Red", black: "Black", lift: "Lift", link: "Walk or skate" };
const DIFFICULTY_COLOR: Record<string, string> = {
  green: "#3AA655",
  blue: "#2E7DD1",
  red: "#D0342C",
  black: "#111318",
  lift: "#C9A7FF",
  link: "#8A94A3",
};

function RoutePageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { userId, resort, members, locations, units, currentRoute, routeOptions, defaultRouteLevel, routeFailure, computeRoute, clearRoute } = useSession();
  const selfReady = locations.some((l) => l.userId === userId);

  const toType = params.get("toType");
  const toId = params.get("toId");

  const destination = useMemo(() => {
    if (toType !== "friend" || !toId) return null;
    const loc = locations.find((l) => l.userId === toId);
    const member = members.find((m) => m.userId === toId);
    if (!loc || !member) return null;
    return { lon: loc.longitude, lat: loc.latitude, label: member.displayName };
  }, [toType, toId, locations, members]);

  const poiDestination = useMemo(() => {
    if (toType !== "poi" || !toId) return null;
    const poi = pois.find((p) => p.id === toId);
    if (!poi) return null;
    return poi;
  }, [toType, toId]);

  // Carry a chosen level over only for the same destination; a new one starts at your own level.
  const sameDestination = currentRoute != null && (toType === "friend" ? currentRoute.friendId === toId : toType === "poi" ? currentRoute.friendId == null && currentRoute.destinationLabel === poiDestination?.name : true);
  const [level, setLevel] = useState<RouteLevel | null>(sameDestination ? currentRoute.level : null);

  useEffect(() => {
    if (destination) {
      computeRoute({ lon: destination.lon, lat: destination.lat }, destination.label, level, toId);
    }
    // Later movement is followed in SessionProvider; this only starts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination != null, selfReady, level]);

  useEffect(() => {
    if (!poiDestination) return;
    const feature = poiFeatureCollection.features.find((f) => f.properties.id === poiDestination.id);
    if (feature) {
      const [lon, lat] = feature.geometry.coordinates;
      computeRoute({ lon, lat }, poiDestination.name, level);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poiDestination?.id, selfReady, level]);

  function cancel() {
    clearRoute();
    router.back();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div>
        <h1 className="text-xl font-bold">
          Route to {currentRoute?.destinationLabel ?? destination?.label ?? poiDestination?.name ?? "destination"}
        </h1>
      </div>

      {routeOptions && (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Route difficulty">
          {LEVELS.map((l) => {
            const route = routeOptions.options[l.id];
            const same = routeOptions.sameAs[l.id];
            const selected = currentRoute?.level === l.id;
            return (
              <button
                key={l.id}
                disabled={!route}
                aria-pressed={selected}
                onClick={() => setLevel(l.id)}
                className={`flex min-h-24 flex-col items-start gap-0.5 rounded-lg border p-2.5 text-left ${
                  selected ? "border-accent bg-accent/10" : "border-border-strong bg-surface-raised"
                } ${route ? "" : "opacity-50"}`}
              >
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  <span aria-hidden className="h-3 w-3 rounded-full ring-1 ring-white/50" style={{ backgroundColor: l.color }} />
                  {l.label}
                </span>
                <span className="text-xs text-snow-muted">{l.hint}</span>
                <span className="mt-auto text-sm font-semibold">{route ? `${route.etaMinutesLow}–${route.etaMinutesHigh} min` : "No route"}</span>
                <span className="text-xs text-snow-muted">{!route ? "" : same ? `Same as ${LEVEL_LABEL[same]}` : `${route.liftCount} lift${route.liftCount === 1 ? "" : "s"}`}</span>
              </button>
            );
          })}
        </div>
      )}

      {routeOptions && !currentRoute && (
        <p role="status" className="rounded-lg border border-stale/40 bg-stale/10 p-3 text-sm">
          <span className="font-semibold text-stale">No {LEVEL_LABEL[level ?? defaultRouteLevel]} route there right now.</span>{" "}
          Pick a harder one only if you&apos;re happy on those pistes. Otherwise ask them to come to you, or agree a meeting point.
        </p>
      )}

      {routeFailure && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
          <p className="font-semibold text-danger">No route right now</p>
          <p className="mt-1 text-snow-muted">{routeFailure.message}</p>
        </div>
      )}

      {currentRoute && (
        <>
          <div className="rounded-lg border border-border-strong bg-surface-raised p-4">
            <p className="text-3xl font-black">{formatEtaRange({ low: currentRoute.result.etaMinutesLow, high: currentRoute.result.etaMinutesHigh })}</p>
            <p className="mt-1 text-sm text-snow-muted">
              {formatDistance(currentRoute.result.totalDistanceMetres, units)} · {currentRoute.result.pisteCount} piste
              {currentRoute.result.pisteCount === 1 ? "" : "s"} · {currentRoute.result.liftCount} lift
              {currentRoute.result.liftCount === 1 ? "" : "s"}
            </p>
            {currentRoute.result.crossesValley && (
              <p className="mt-2 inline-block rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">
                Changes sector
              </p>
            )}
          </div>

          {currentRoute.result.destinationNote && <p className="rounded-lg bg-accent/10 p-3 text-sm">{currentRoute.result.destinationNote}</p>}
          <Button size="lg" className="w-full justify-center" onClick={() => router.push("/map")}>
            Show on map
          </Button>
          <ol className="flex flex-col gap-2">
            {currentRoute.result.steps.map((step, i) => (
              <li key={`${step.edgeId}-${i}`} className="flex items-center gap-3 rounded-lg border border-border-strong bg-surface-raised p-3">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/50"
                  style={{ backgroundColor: DIFFICULTY_COLOR[step.difficulty] }}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{step.name}</p>
                  <p className="text-xs text-snow-muted">
                    {step.type === "lift" ? "Lift" : DIFFICULTY_LABEL[step.difficulty]} ·{" "}
                    {formatDistance(step.distanceMetres, units)} ·{" "}
                    {Math.round((step.durationSeconds + (step.waitSeconds ?? 0)) / 60)} min
                    {step.status === "unknown" && step.type !== "link" && " · status unknown"}
                    {!step.confirmed && " · line approximate"}
                  </p>
                </div>
                <span className="text-xs text-snow-faint">
                  {formatAltitude(step.startAltitudeMetres, units)} → {formatAltitude(step.endAltitudeMetres, units)}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-relaxed text-snow-muted">
            {resort.board
              ? currentRoute.result.hasUnknownStatus ? "Avoids everything the resort lists as closed. Some parts of this route have no published status." : "Everything on this route is listed as open."
              : "Open and closed lifts aren't available right now, so this route may use something that's shut."}{" "}
            Times are estimates that include typical queues. Always follow the signs on the mountain.
          </p>
        </>
      )}

      <div className="mt-auto flex gap-2 pt-4">
        <Button variant="secondary" className="flex-1 justify-center" onClick={cancel}>
          Cancel
        </Button>
        <Button
          className="flex-1 justify-center"
          onClick={() => destination && computeRoute({ lon: destination.lon, lat: destination.lat }, destination.label, level, toId)}
        >
          Recalculate
        </Button>
      </div>
    </main>
  );
}

export default function RoutePage() {
  return (
    <Suspense>
      <RoutePageInner />
    </Suspense>
  );
}
