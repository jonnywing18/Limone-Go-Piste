"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapView } from "@/components/map/MapView";
import { PocketMode } from "@/components/map/PocketMode";
import { WeatherCard } from "@/components/map/WeatherCard";
import { BottomNav } from "@/components/nav/BottomNav";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { useOffline } from "@/hooks/useOffline";
import { REGION_ORDER, REGIONS } from "@/lib/config/regions";
import { describeLastUpdated, freshnessState } from "@/lib/geo/freshness";

export default function MapPage() {
  const router = useRouter();
  const { backend, userId, initializing, profile, group, members, locations, mapRegion, setMapRegion, trackingActive, startTracking, stopTrackingAndSubmit, geolocation, setSharingEnabled, currentRoute, clearRoute, connectionState, resort, screenHeld } = useSession();
  const [pocket, setPocket] = useState(false);
  const offline = useOffline(backend);

  useEffect(() => {
    if (!initializing && (!profile || !group)) {
      router.replace("/");
    }
  }, [initializing, profile, group, router]);

  useEffect(() => {
    // So "route to a friend" still opens if the signal drops later.
    router.prefetch("/route");
  }, [router]);

  const friends = useMemo(
    () =>
      locations.map((loc) => {
        const member = members.find((m) => m.userId === loc.userId);
        return {
          location: loc,
          displayName: loc.userId === userId ? "You" : member?.displayName ?? "Skier",
          markerColor: member?.markerColor ?? "#ff7a29",
          isSelf: loc.userId === userId,
        };
      }),
    [locations, members, userId]
  );

  const self = friends.find((f) => f.isSelf);
  const selfMember = members.find((m) => m.userId === userId);

  if (initializing) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-snow-muted">Loading your group…</p>
      </main>
    );
  }

  if (!profile || !group) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-snow-muted">Redirecting…</p>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <div className="absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-3 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
        <div className="flex items-center justify-between gap-2">
          <Link href="/group" className="text-lg font-black tracking-tight">
            Go<span className="text-accent">Piste</span>
          </Link>
          <div className="flex items-center gap-2">
            {(!offline.isOnline || connectionState === "disconnected") && (
              <span className="rounded-full bg-danger/90 px-2.5 py-1 text-xs font-semibold text-snow">No signal</span>
            )}
            <SharingBadge
              enabled={selfMember?.sharingEnabled ?? true}
              onToggle={() => setSharingEnabled(!(selfMember?.sharingEnabled ?? true))}
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {REGION_ORDER.map((id) => (
            <Chip key={id} active={mapRegion === id} onClick={() => setMapRegion(id)} accentColor={REGIONS[id].accentColor}>
              {REGIONS[id].shortLabel}
            </Chip>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <WeatherCard region={mapRegion} />
          {self && (
            <div className="rounded-lg bg-surface-raised/90 px-3 py-2 text-xs text-snow shadow">
              {Math.round(self.location.altitudeMetres)} m
              {self.location.altitudeSource === "estimated" && <span className="text-snow-faint"> (est.)</span>}
            </div>
          )}
        </div>
      </div>

      <MapView
        region={mapRegion}
        friends={friends}
        onSelectFriend={(id) => router.push(id === userId ? "/stats" : `/friend/${id}`)}
        onSelectPoi={(id) => router.push(`/places?focus=${id}`)}
        meetingPoiId={group.meetingPoiId}
        statuses={resort.board?.statuses ?? null}
        routeGeoJson={currentRoute?.geoJsonFeature ?? null}
      />

      {currentRoute && (
        <div className="absolute inset-x-3 bottom-52 z-10 flex items-center justify-between rounded-lg bg-surface-raised/95 px-4 py-2 text-sm shadow-lg backdrop-blur">
          <Link href={currentRoute.friendId ? `/route?toType=friend&toId=${currentRoute.friendId}` : "/route"} className="min-w-0 truncate">
            <strong>{currentRoute.destinationLabel}</strong>, {currentRoute.result.etaMinutesLow}–{currentRoute.result.etaMinutesHigh} min
          </Link>
          <button className="touch-target text-xs font-semibold text-danger" onClick={clearRoute}>
            Clear
          </button>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-36 z-10 flex gap-2 overflow-x-auto px-3 py-1">
        {members.filter((m) => m.userId !== userId).map((m) => {
          const loc = locations.find((l) => l.userId === m.userId);
          const fresh = loc ? freshnessState(loc.updatedAtMs) : null;
          return (
            <Link key={m.userId} href={`/friend/${m.userId}`} aria-label={`Find ${m.displayName}`} className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface-raised/95 py-1 pl-1.5 pr-3.5 text-sm shadow-lg" style={{ opacity: fresh === "live" || fresh === "stale" ? 1 : 0.6 }}>
              <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-base" style={{ backgroundColor: m.markerColor }}>{m.displayName.slice(0, 1).toUpperCase()}</span>
              <span className="font-semibold">{m.displayName}</span>
              <span className="text-xs text-snow-muted">{!loc ? (m.sharingEnabled ? "no position" : "not sharing") : fresh === "live" ? "live" : describeLastUpdated(loc.updatedAtMs)}</span>
            </Link>
          );
        })}
      </div>

      <div className="absolute inset-x-0 bottom-20 z-10 flex justify-center px-3">
        <div className="flex w-full max-w-md items-center justify-center gap-3 rounded-full bg-surface-raised/95 px-4 py-2 shadow-lg backdrop-blur">
          {geolocation.status !== "granted" && (
            <Button size="md" variant="secondary" onClick={() => geolocation.requestPermission()}>
              {geolocation.status === "requesting" ? "Finding you…" : "Enable location"}
            </Button>
          )}
          {geolocation.status === "granted" && !trackingActive && (
            <Button size="md" onClick={startTracking}>
              Start tracking
            </Button>
          )}
          {backend.mode === "connected" && geolocation.status === "granted" && (
            <Button size="md" variant="secondary" onClick={() => setPocket(true)}>
              Pocket mode
            </Button>
          )}
          {trackingActive && (
            <Button size="md" variant="danger" onClick={() => stopTrackingAndSubmit().then(() => router.push("/summary"))}>
              Finish day
            </Button>
          )}
        </div>
      </div>

      {geolocation.errorMessage && geolocation.status !== "granted" && (
        <p role="alert" className="absolute inset-x-3 bottom-52 z-20 rounded-lg bg-surface-raised/95 p-3 text-sm text-danger shadow-lg">{geolocation.errorMessage}</p>
      )}

      {pocket && <PocketMode onExit={() => setPocket(false)} held={screenHeld} sharing={selfMember?.sharingEnabled ?? false} self={self?.location ?? null} />}

      <BottomNav />
    </main>
  );
}

function SharingBadge({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`touch-target flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${
        enabled ? "bg-live/20 text-live" : "bg-surface-overlay text-snow-muted"
      }`}
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${enabled ? "bg-live" : "bg-offline"}`} />
      {enabled ? "Sharing" : "Not sharing"}
    </button>
  );
}
