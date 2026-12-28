"use client";

import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { useSession } from "@/hooks/SessionProvider";
import { freshnessState, describeLastUpdated } from "@/lib/geo/freshness";
import { haversineDistanceMetres } from "@/lib/geo/haversine";
import { regionForCoordinate, REGIONS } from "@/lib/config/regions";
import { formatAltitude, formatDistance, formatSpeed } from "@/lib/units/format";

export default function FriendDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, members, locations, units, logEvent } = useSession();

  const friendId = params.id;
  const member = members.find((m) => m.userId === friendId);
  const loc = locations.find((l) => l.userId === friendId);
  const selfLoc = locations.find((l) => l.userId === userId);

  if (!member || !loc) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-snow-muted">This friend isn&apos;t sharing their location right now.</p>
        <Link href="/map" className="text-sm font-semibold text-accent">
          Back to map
        </Link>
      </main>
    );
  }

  const fresh = freshnessState(loc.updatedAtMs);
  const region = regionForCoordinate([loc.longitude, loc.latitude]);
  const distanceMetres = selfLoc
    ? haversineDistanceMetres([selfLoc.longitude, selfLoc.latitude], [loc.longitude, loc.latitude])
    : null;
  const elevationDiff = selfLoc ? loc.altitudeMetres - selfLoc.altitudeMetres : null;

  function routeToFriend() {
    logEvent("friend_selected", { friendId });
    router.push(`/route?toType=friend&toId=${friendId}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <Link href="/map" className="text-sm text-snow-muted">
        ← Back to map
      </Link>

      <div className="flex items-center gap-4">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-base"
          style={{ backgroundColor: member.markerColor }}
        >
          {member.displayName.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <h1 className="text-2xl font-bold">{member.displayName}</h1>
          <p className="text-sm capitalize text-snow-muted">{member.ability}</p>
        </div>
        <StatusPill state={fresh} className="ml-auto" />
      </div>

      {fresh === "offline" && (
        <p className="rounded-lg bg-surface-raised p-3 text-sm text-snow-muted">
          {member.displayName} hasn&apos;t updated in a while — their position below may be out of date.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Region" value={REGIONS[region].label} />
        <Stat label="Altitude" value={formatAltitude(loc.altitudeMetres, units)} />
        <Stat label="Speed" value={loc.speedKmh != null ? formatSpeed(loc.speedKmh, units) : "—"} />
        <Stat label="Last update" value={describeLastUpdated(loc.updatedAtMs)} />
        <Stat label="Distance from you" value={distanceMetres != null ? formatDistance(distanceMetres, units) : "Unavailable"} />
        <Stat
          label="Elevation vs you"
          value={elevationDiff != null ? `${elevationDiff > 0 ? "+" : ""}${Math.round(elevationDiff)} m` : "Unavailable"}
        />
      </dl>

      <Button size="lg" className="w-full justify-center" onClick={routeToFriend}>
        Route to {member.displayName}
      </Button>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border-strong bg-surface-raised p-3">
      <dt className="text-xs text-snow-muted">{label}</dt>
      <dd className="mt-1 text-base font-semibold">{value}</dd>
    </div>
  );
}
