/**
 * Privacy-radius fuzzing. When a member enables an approximate-position
 * setting, other group members see a stable offset position within the
 * configured radius rather than their exact coordinates — and the offset
 * rotates periodically instead of exposing one permanent bias.
 *
 * The offset is derived deterministically from (userId, rotation epoch) so
 * every viewer computes the same fuzzed point without the server needing to
 * broadcast the offset itself — but this module is also usable server-side
 * to redact the exact position before it ever reaches other clients' reads.
 */
import { PRIVACY_LIMITS } from "@/lib/config/limits";

function seededUnit(seedStr: string): { dx: number; dy: number } {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  const angle = (h % 3600) / 3600 * Math.PI * 2;
  const magnitudeSeed = ((h >>> 4) % 1000) / 1000; // 0..1
  return { dx: Math.cos(angle) * magnitudeSeed, dy: Math.sin(angle) * magnitudeSeed };
}

export function rotationEpoch(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / PRIVACY_LIMITS.offsetRotationIntervalMs);
}

/**
 * Returns a fuzzed [lon, lat] within `radiusMetres` of the true position,
 * stable for the current rotation epoch. Radius 0 returns the true position
 * unchanged (privacy radius disabled).
 */
export function applyPrivacyRadius(
  userId: string,
  truePosition: { lon: number; lat: number },
  radiusMetres: number,
  nowMs: number = Date.now()
): { lon: number; lat: number } {
  if (radiusMetres <= 0) return truePosition;

  const epoch = rotationEpoch(nowMs);
  const { dx, dy } = seededUnit(`${userId}:${epoch}`);

  const metresPerDegLat = 111_320;
  const metresPerDegLon = 111_320 * Math.cos((truePosition.lat * Math.PI) / 180);

  return {
    lon: truePosition.lon + (dx * radiusMetres) / metresPerDegLon,
    lat: truePosition.lat + (dy * radiusMetres) / metresPerDegLat,
  };
}
