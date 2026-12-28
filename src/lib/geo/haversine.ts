const EARTH_RADIUS_M = 6_371_000;

export type LonLat = [number, number];

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance between two [lon, lat] points, in metres. */
export function haversineDistanceMetres(a: LonLat, b: LonLat): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Straight-line 3D distance accounting for altitude difference, in metres. */
export function slopeDistanceMetres(a: LonLat, altA: number, b: LonLat, altB: number): number {
  const horizontal = haversineDistanceMetres(a, b);
  const vertical = altB - altA;
  return Math.sqrt(horizontal ** 2 + vertical ** 2);
}

/** Initial compass bearing from a to b, in degrees [0, 360). */
export function bearingDegrees(a: LonLat, b: LonLat): number {
  const [lon1, lat1] = a.map(toRad) as LonLat;
  const [lon2, lat2] = b.map(toRad) as LonLat;
  const dLon = lon2 - lon1;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const theta = Math.atan2(y, x);
  return ((theta * 180) / Math.PI + 360) % 360;
}

/** Speed in km/h implied by two timestamped points. Returns 0 for non-positive elapsed time. */
export function impliedSpeedKmh(a: LonLat, aTimeMs: number, b: LonLat, bTimeMs: number): number {
  const elapsedS = (bTimeMs - aTimeMs) / 1000;
  if (elapsedS <= 0) return 0;
  const metres = haversineDistanceMetres(a, b);
  return (metres / elapsedS) * 3.6;
}
