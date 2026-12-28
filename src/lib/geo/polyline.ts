import { haversineDistanceMetres, type LonLat } from "@/lib/geo/haversine";

/** Interpolates a point at fractional distance `t` (0..1) along a polyline. */
export function interpolateAlongLine(coords: LonLat[], t: number): LonLat {
  if (coords.length === 0) throw new Error("Cannot interpolate an empty line");
  if (coords.length === 1) return coords[0];
  const clamped = Math.max(0, Math.min(1, t));

  const segmentLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const len = haversineDistanceMetres(coords[i], coords[i + 1]);
    segmentLengths.push(len);
    total += len;
  }
  if (total === 0) return coords[0];

  let target = clamped * total;
  for (let i = 0; i < segmentLengths.length; i++) {
    if (target <= segmentLengths[i] || i === segmentLengths.length - 1) {
      const segT = segmentLengths[i] === 0 ? 0 : target / segmentLengths[i];
      const [lon1, lat1] = coords[i];
      const [lon2, lat2] = coords[i + 1];
      return [lon1 + (lon2 - lon1) * segT, lat1 + (lat2 - lat1) * segT];
    }
    target -= segmentLengths[i];
  }
  return coords[coords.length - 1];
}
