import { haversineDistanceMetres } from "@/lib/geo/haversine";

export interface ElevationLookupNode {
  id: string;
  lon: number;
  lat: number;
  altitude: number;
}

export interface ElevationResult {
  altitudeMetres: number;
  source: "device" | "estimated";
}

/** In-memory cache so repeated lookups for nearby points don't recompute the nearest-node scan every time. */
const cache = new Map<string, number>();

function cacheKey(lon: number, lat: number): string {
  // ~10m grid — coarse enough to be an effective cache, fine enough not to blur regions.
  return `${lon.toFixed(4)},${lat.toFixed(4)}`;
}

/**
 * Altitude resolution order per the product brief:
 *  1. Device-provided altitude, when present and reasonably accurate.
 *  2. A cached terrain-elevation lookup (this in-memory nearest-graph-node
 *     table doubles as that cache for the pilot — see DATA_SOURCES.md).
 *  3. A configured elevation API — not called per-update, only to backfill
 *     the cache; disabled by default in the pilot since no key is required.
 *  4. The elevation of the nearest route-graph node.
 *
 * Steps 2 and 4 collapse to the same lookup in the pilot implementation
 * (no separate terrain-tile dataset is bundled), but are kept as distinct
 * named steps so a future terrain dataset can be slotted into step 2
 * without changing callers.
 */
export function resolveAltitude(
  point: { lon: number; lat: number },
  deviceAltitudeMetres: number | null,
  deviceAltitudeAccuracyMetres: number | null,
  nodes: ElevationLookupNode[]
): ElevationResult {
  if (deviceAltitudeMetres != null && (deviceAltitudeAccuracyMetres == null || deviceAltitudeAccuracyMetres <= 50)) {
    return { altitudeMetres: deviceAltitudeMetres, source: "device" };
  }

  const key = cacheKey(point.lon, point.lat);
  const cached = cache.get(key);
  if (cached != null) {
    return { altitudeMetres: cached, source: "estimated" };
  }

  if (nodes.length === 0) {
    return { altitudeMetres: 0, source: "estimated" };
  }

  let nearest = nodes[0];
  let best = Infinity;
  for (const node of nodes) {
    const d = haversineDistanceMetres([point.lon, point.lat], [node.lon, node.lat]);
    if (d < best) {
      best = d;
      nearest = node;
    }
  }

  cache.set(key, nearest.altitude);
  return { altitudeMetres: nearest.altitude, source: "estimated" };
}

export function clearElevationCache(): void {
  cache.clear();
}
