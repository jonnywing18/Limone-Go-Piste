export interface AltitudeSample {
  altitudeMetres: number;
  timestampMs: number;
  speedKmh: number | null;
}

export interface ClassificationResult {
  estimatedRuns: number;
  estimatedLifts: number;
  confidence: "low" | "medium" | "high";
}

const MIN_RUN_VERTICAL_DROP_METRES = 40;
const MIN_LIFT_VERTICAL_GAIN_METRES = 80;
const MIN_SEGMENT_DURATION_MS = 20_000;
const LIFT_MAX_AVG_SPEED_KMH = 18; // riding a lift is slow horizontally relative to its vertical gain

type Direction = "descending" | "ascending" | "flat";

function directionBetween(a: AltitudeSample, b: AltitudeSample): Direction {
  const delta = b.altitudeMetres - a.altitudeMetres;
  if (delta <= -2) return "descending";
  if (delta >= 2) return "ascending";
  return "flat";
}

/**
 * Pilot run/lift classifier: a hysteresis state machine over the smoothed
 * altitude timeline. Sustained descent of at least MIN_RUN_VERTICAL_DROP
 * counts as one run; sustained ascent of at least MIN_LIFT_VERTICAL_GAIN
 * with a low average speed (consistent with riding, not skinning uphill)
 * counts as one lift ride. This is intentionally simple and will
 * occasionally over/under-count — see the manual correction controls in the
 * Live Stats screen, and KNOWN_LIMITATIONS.md.
 */
export function classifyRunsAndLifts(samples: AltitudeSample[]): ClassificationResult {
  if (samples.length < 2) return { estimatedRuns: 0, estimatedLifts: 0, confidence: "low" };

  let runs = 0;
  let lifts = 0;

  let segmentStart = samples[0];
  let segmentDirection: Direction = "flat";
  let segmentPeakDrop = 0;
  let segmentPeakGain = 0;

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const dir = directionBetween(prev, curr);

    if (dir !== segmentDirection && dir !== "flat") {
      // Direction changed — evaluate whether the segment we were just in
      // qualifies as a completed run or lift before starting a new one.
      const durationMs = prev.timestampMs - segmentStart.timestampMs;
      const avgSpeed = averageSpeed(samples, segmentStart.timestampMs, prev.timestampMs);

      if (
        segmentDirection === "descending" &&
        segmentPeakDrop >= MIN_RUN_VERTICAL_DROP_METRES &&
        durationMs >= MIN_SEGMENT_DURATION_MS
      ) {
        runs += 1;
      } else if (
        segmentDirection === "ascending" &&
        segmentPeakGain >= MIN_LIFT_VERTICAL_GAIN_METRES &&
        durationMs >= MIN_SEGMENT_DURATION_MS &&
        avgSpeed <= LIFT_MAX_AVG_SPEED_KMH
      ) {
        lifts += 1;
      }

      segmentStart = prev;
      segmentDirection = dir;
      segmentPeakDrop = 0;
      segmentPeakGain = 0;
    } else if (segmentDirection === "flat") {
      segmentDirection = dir;
    }

    const netFromStart = curr.altitudeMetres - segmentStart.altitudeMetres;
    if (netFromStart < 0) segmentPeakDrop = Math.max(segmentPeakDrop, -netFromStart);
    if (netFromStart > 0) segmentPeakGain = Math.max(segmentPeakGain, netFromStart);
  }

  // Close the final in-progress segment the same way.
  const last = samples[samples.length - 1];
  const durationMs = last.timestampMs - segmentStart.timestampMs;
  const avgSpeed = averageSpeed(samples, segmentStart.timestampMs, last.timestampMs);
  if (segmentDirection === "descending" && segmentPeakDrop >= MIN_RUN_VERTICAL_DROP_METRES && durationMs >= MIN_SEGMENT_DURATION_MS) {
    runs += 1;
  } else if (
    segmentDirection === "ascending" &&
    segmentPeakGain >= MIN_LIFT_VERTICAL_GAIN_METRES &&
    durationMs >= MIN_SEGMENT_DURATION_MS &&
    avgSpeed <= LIFT_MAX_AVG_SPEED_KMH
  ) {
    lifts += 1;
  }

  const confidence: ClassificationResult["confidence"] = samples.length > 50 ? "medium" : "low";
  return { estimatedRuns: runs, estimatedLifts: lifts, confidence };
}

function averageSpeed(samples: AltitudeSample[], fromMs: number, toMs: number): number {
  const inRange = samples.filter((s) => s.timestampMs >= fromMs && s.timestampMs <= toMs && s.speedKmh != null);
  if (inRange.length === 0) return 0;
  return inRange.reduce((sum, s) => sum + (s.speedKmh ?? 0), 0) / inRange.length;
}
