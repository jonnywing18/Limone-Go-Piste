import { filterLocationSample } from "@/lib/geo/filters";
import { resolveAltitude } from "@/lib/geo/elevation";
import { haversineDistanceMetres } from "@/lib/geo/haversine";
import { LOCATION_UPDATE_POLICY } from "@/lib/config/limits";
import { skiGraph } from "@/lib/data/snapshot";
import type { FilteredLocationSample, RawLocationSample } from "@/types";

const elevationNodes = skiGraph.nodes.map((n) => ({ id: n.id, lon: n.lon, lat: n.lat, altitude: n.altitude }));

export interface IngestResult {
  accepted: FilteredLocationSample | null;
  rejectedReason: string | null;
  shouldWriteToServer: boolean;
}

/**
 * Client-side location pipeline shared by the real-device GPS path (both
 * Connected Pilot Mode and Demo Mode's "use my real device" toggle): filters
 * the raw reading, resolves altitude, and decides — per the configured
 * update policy — whether this reading is worth an immediate server write
 * or can wait for the next one, so we don't hammer the backend on every GPS
 * tick.
 */
export class LocationPublisher {
  private previous: FilteredLocationSample | null = null;
  private lastServerWriteAtMs = 0;
  private lastServerWritePosition: { lon: number; lat: number } | null = null;
  private batterySaver = false;

  /** The next accepted reading goes out straight away (used when sharing is switched back on). */
  sendNext(): void {
    this.lastServerWriteAtMs = 0;
  }

  /** Battery-saving mode roughly triples the server-write interval (Settings screen control). */
  setBatterySaver(enabled: boolean): void {
    this.batterySaver = enabled;
  }

  ingest(raw: RawLocationSample, nowMs: number = Date.now()): IngestResult {
    const outcome = filterLocationSample(raw, this.previous, nowMs);
    if (outcome.rejected) {
      return { accepted: null, rejectedReason: outcome.reason, shouldWriteToServer: false };
    }

    const resolvedAltitude = resolveAltitude(
      { lon: outcome.longitude, lat: outcome.latitude },
      outcome.altitudeMetres,
      outcome.altitudeAccuracyMetres,
      elevationNodes
    );

    const accepted: FilteredLocationSample = {
      ...outcome,
      altitudeMetres: resolvedAltitude.altitudeMetres,
      altitudeSource: resolvedAltitude.source,
    };

    this.previous = accepted;

    const timeSinceWriteMs = nowMs - this.lastServerWriteAtMs;
    const movedMetres = this.lastServerWritePosition
      ? haversineDistanceMetres(
          [this.lastServerWritePosition.lon, this.lastServerWritePosition.lat],
          [accepted.longitude, accepted.latitude]
        )
      : Infinity;

    const throttleMs = this.batterySaver ? LOCATION_UPDATE_POLICY.serverWriteThrottleMs * 3 : LOCATION_UPDATE_POLICY.serverWriteThrottleMs;
    const materialMovementMetres = this.batterySaver
      ? LOCATION_UPDATE_POLICY.materialMovementMetres * 2
      : LOCATION_UPDATE_POLICY.materialMovementMetres;
    const shouldWriteToServer = timeSinceWriteMs >= throttleMs || (movedMetres >= materialMovementMetres && timeSinceWriteMs >= throttleMs / 2);

    if (shouldWriteToServer) {
      this.lastServerWriteAtMs = nowMs;
      this.lastServerWritePosition = { lon: accepted.longitude, lat: accepted.latitude };
    }

    return { accepted, rejectedReason: null, shouldWriteToServer };
  }

  reset(): void {
    this.previous = null;
    this.lastServerWriteAtMs = 0;
    this.lastServerWritePosition = null;
  }
}
