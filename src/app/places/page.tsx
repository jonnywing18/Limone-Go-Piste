"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { BottomNav } from "@/components/nav/BottomNav";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { useSession } from "@/hooks/SessionProvider";
import { pois } from "@/lib/data/snapshot";
import { REGION_ORDER, REGIONS } from "@/lib/config/regions";
import { formatAltitude } from "@/lib/units/format";
import type { RegionId } from "@/lib/config/regions";

const TYPE_LABELS: Record<string, string> = {
  restaurant: "Restaurant",
  bar: "Bar",
  mountain_restaurant: "Mountain restaurant",
  cafe: "Café",
  major_lift_station: "Lift station",
  meeting_point: "Meeting point",
};

function PlacesPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { units, group, setMeetingPoint, logEvent, mapRegion } = useSession();
  const [region, setRegion] = useState<RegionId>(mapRegion);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const focusId = params.get("focus");

  const filtered = useMemo(
    () =>
      pois.filter((poi) => {
        if (region !== "full" && poi.region !== region) return false;
        if (typeFilter && poi.type !== typeFilter) return false;
        return true;
      }),
    [region, typeFilter]
  );

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Places</h1>
        <Link href="/map" className="text-sm text-snow-muted">
          Back to map
        </Link>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {REGION_ORDER.map((id) => (
          <Chip key={id} active={region === id} onClick={() => setRegion(id)} accentColor={REGIONS[id].accentColor}>
            {REGIONS[id].shortLabel}
          </Chip>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <Chip active={typeFilter === null} onClick={() => setTypeFilter(null)}>
          All
        </Chip>
        {Object.entries(TYPE_LABELS).map(([id, label]) => (
          <Chip key={id} active={typeFilter === id} onClick={() => setTypeFilter(id)}>
            {label}
          </Chip>
        ))}
      </div>

      <ul className="flex flex-col gap-2">
        {filtered.map((poi) => (
          <li
            key={poi.id}
            id={poi.id}
            className={`rounded-lg border p-3 ${focusId === poi.id ? "border-accent bg-accent/10" : "border-border-strong bg-surface-raised"}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{poi.name}</p>
                <p className="text-xs text-snow-muted">
                  {TYPE_LABELS[poi.type]} · {REGIONS[poi.region].label} · {formatAltitude(poi.altitudeMetres, units)}
                </p>
                <p className="mt-1 text-sm text-snow-muted">{poi.description}</p>
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button
                size="md"
                variant="secondary"
                onClick={() => router.push(`/route?toType=poi&toId=${poi.id}`)}
              >
                Route here
              </Button>
              {group && (
                <Button
                  size="md"
                  onClick={async () => {
                    await setMeetingPoint(poi.id);
                    logEvent("meeting_point_selected", { poiId: poi.id });
                    router.push("/group");
                  }}
                >
                  Meet here
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <BottomNav />
    </main>
  );
}

export default function PlacesPage() {
  return (
    <Suspense>
      <PlacesPageInner />
    </Suspense>
  );
}
