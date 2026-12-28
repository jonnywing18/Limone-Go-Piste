import { describe, expect, it } from "vitest";
import { filterLocationSample, smoothedAltitude, verticalDescentDeltaMetres } from "@/lib/geo/filters";
import type { FilteredLocationSample, RawLocationSample } from "@/types";

function sample(overrides: Partial<RawLocationSample> = {}): RawLocationSample {
  return {
    latitude: 45.4149,
    longitude: 6.6355,
    accuracyMetres: 10,
    altitudeMetres: 1850,
    altitudeAccuracyMetres: 5,
    speedMetresPerSecond: 3,
    headingDegrees: 180,
    timestampMs: Date.now(),
    ...overrides,
  };
}

describe("filterLocationSample", () => {
  it("accepts a plausible first reading", () => {
    const result = filterLocationSample(sample(), null);
    expect(result.rejected).toBeFalsy();
  });

  it("rejects a reading with a stale timestamp", () => {
    const now = Date.now();
    const result = filterLocationSample(sample({ timestampMs: now - 10 * 60_000 }), null, now);
    expect(result.rejected).toBe(true);
    if (result.rejected) expect(result.reason).toBe("stale-timestamp");
  });

  it("rejects a reading with very poor accuracy outright", () => {
    const result = filterLocationSample(sample({ accuracyMetres: 500 }), null);
    expect(result.rejected).toBe(true);
    if (result.rejected) expect(result.reason).toBe("poor-accuracy");
  });

  it("flags (does not reject) moderately poor accuracy as reduced confidence", () => {
    const result = filterLocationSample(sample({ accuracyMetres: 120 }), null);
    expect(result.rejected).toBeFalsy();
    if (!result.rejected) expect(result.confidence).toBe("reduced");
  });

  it("rejects an impossible coordinate jump between consecutive samples", () => {
    const t0 = Date.now();
    const first = filterLocationSample(sample({ timestampMs: t0 }), null, t0) as FilteredLocationSample;
    // ~50km away, 5 seconds later — impossible for a skier.
    const second = filterLocationSample(
      sample({ latitude: 45.85, longitude: 7.0, timestampMs: t0 + 5000 }),
      first,
      t0 + 5000
    );
    expect(second.rejected).toBe(true);
    if (second.rejected) expect(["impossible-jump", "speed-spike"]).toContain(second.reason);
  });

  it("rejects a duplicate point (same place, sub-second apart)", () => {
    const t0 = Date.now();
    const first = filterLocationSample(sample({ timestampMs: t0 }), null, t0) as FilteredLocationSample;
    const second = filterLocationSample(sample({ timestampMs: t0 + 200 }), first, t0 + 200);
    expect(second.rejected).toBe(true);
    if (second.rejected) expect(second.reason).toBe("duplicate");
  });

  it("accepts a realistic sequence of skiing movement", () => {
    const t0 = Date.now();
    const first = filterLocationSample(sample({ timestampMs: t0 }), null, t0) as FilteredLocationSample;
    // ~30m further downhill, 5 seconds later — a plausible skiing speed.
    const second = filterLocationSample(
      sample({ latitude: 45.41465, longitude: 6.6355, timestampMs: t0 + 5000 }),
      first,
      t0 + 5000
    );
    expect(second.rejected).toBeFalsy();
  });
});

describe("smoothedAltitude", () => {
  it("averages the rolling window", () => {
    expect(smoothedAltitude([1000, 1000, 1000])).toBeCloseTo(1000);
    expect(smoothedAltitude([1000, 1010, 990])).toBeCloseTo(1000);
  });

  it("returns 0 for an empty window", () => {
    expect(smoothedAltitude([])).toBe(0);
  });
});

describe("verticalDescentDeltaMetres", () => {
  it("ignores small fluctuations within the noise band", () => {
    expect(verticalDescentDeltaMetres(1000, 998)).toBe(0);
  });

  it("counts a material downward movement", () => {
    expect(verticalDescentDeltaMetres(1000, 950)).toBe(50);
  });

  it("never returns a negative value for an ascent", () => {
    expect(verticalDescentDeltaMetres(1000, 1050)).toBe(0);
  });
});
