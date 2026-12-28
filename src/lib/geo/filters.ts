import { GPS_FILTER } from "@/lib/config/limits";
import { haversineDistanceMetres, impliedSpeedKmh } from "@/lib/geo/haversine";
import type {
  FilteredLocationSample,
  RawLocationSample,
  RejectedLocationSample,
} from "@/types";

export type FilterOutcome = FilteredLocationSample | RejectedLocationSample;

/**
 * GPS filtering pipeline. Runs each new raw sample against the previously
 * accepted sample and rejects readings that can't reflect real movement on
 * skis, while flagging (not discarding) merely uncertain ones.
 *
 * The same pipeline processes real device readings and simulator output.
 */
export function filterLocationSample(
  sample: RawLocationSample,
  previous: FilteredLocationSample | null,
  nowMs: number = Date.now()
): FilterOutcome {
  if (nowMs - sample.timestampMs > GPS_FILTER.maxTimestampAgeMs) {
    return { rejected: true, reason: "stale-timestamp", sample };
  }

  if (sample.accuracyMetres > GPS_FILTER.maxAccuracyMetres * 2) {
    // Beyond even "reduced confidence" territory — not usable at all.
    return { rejected: true, reason: "poor-accuracy", sample };
  }

  if (previous) {
    const distance = haversineDistanceMetres(
      [previous.longitude, previous.latitude],
      [sample.longitude, sample.latitude]
    );
    const dtMs = sample.timestampMs - previous.timestampMs;

    if (dtMs <= 0) {
      return { rejected: true, reason: "duplicate", sample };
    }

    if (
      dtMs < GPS_FILTER.duplicateWindowMs &&
      distance < GPS_FILTER.duplicateDistanceMetres
    ) {
      return { rejected: true, reason: "duplicate", sample };
    }

    const impliedKmh = impliedSpeedKmh(
      [previous.longitude, previous.latitude],
      previous.timestampMs,
      [sample.longitude, sample.latitude],
      sample.timestampMs
    );

    if (impliedKmh > GPS_FILTER.speedSpikeRejectKmh) {
      return { rejected: true, reason: "speed-spike", sample };
    }

    if (impliedKmh > GPS_FILTER.maxPlausibleSpeedKmh) {
      return { rejected: true, reason: "impossible-jump", sample };
    }
  }

  const confidence: "normal" | "reduced" =
    sample.accuracyMetres > GPS_FILTER.maxAccuracyMetres ? "reduced" : "normal";

  return {
    ...sample,
    altitudeSource: sample.altitudeMetres != null ? "device" : "estimated",
    confidence,
    rejected: false,
  };
}

/**
 * Smooths altitude across a short rolling window to suppress GPS vertical
 * noise, without hiding genuine descent. Returns the smoothed altitude for
 * the newest point.
 */
export function smoothedAltitude(recentAltitudes: number[]): number {
  if (recentAltitudes.length === 0) return 0;
  const window = recentAltitudes.slice(-GPS_FILTER.smoothingWindowSize);
  return window.reduce((sum, a) => sum + a, 0) / window.length;
}

/**
 * Vertical descent between two smoothed altitude readings, counting only
 * material downward movement and ignoring noise-band fluctuations or ascent
 * (lift rides, walking uphill).
 */
export function verticalDescentDeltaMetres(previousAltitude: number, currentAltitude: number): number {
  const drop = previousAltitude - currentAltitude;
  if (drop <= GPS_FILTER.verticalNoiseBandMetres) return 0;
  return drop;
}
