import { describe, expect, it } from "vitest";
import { classifyRunsAndLifts, type AltitudeSample } from "@/lib/stats/classification";
import { SkiTracker } from "@/lib/stats/tracker";
import type { FilteredLocationSample } from "@/types";

function altSample(altitudeMetres: number, secondsFromStart: number, speedKmh: number | null = 20): AltitudeSample {
  return { altitudeMetres, timestampMs: secondsFromStart * 1000, speedKmh };
}

describe("classifyRunsAndLifts", () => {
  it("counts one run for a sustained descent", () => {
    const samples: AltitudeSample[] = [];
    for (let t = 0; t <= 60; t += 5) samples.push(altSample(2000 - t * 2, t, 25)); // 120m drop over 60s
    const result = classifyRunsAndLifts(samples);
    expect(result.estimatedRuns).toBe(1);
  });

  it("counts one lift for a sustained, slow ascent", () => {
    const samples: AltitudeSample[] = [];
    for (let t = 0; t <= 120; t += 10) samples.push(altSample(1500 + t * 1.5, t, 8)); // 180m climb, slow speed
    const result = classifyRunsAndLifts(samples);
    expect(result.estimatedLifts).toBe(1);
  });

  it("does not count small fluctuations as a run", () => {
    const samples: AltitudeSample[] = [
      altSample(2000, 0),
      altSample(1998, 5),
      altSample(2001, 10),
      altSample(1999, 15),
    ];
    const result = classifyRunsAndLifts(samples);
    expect(result.estimatedRuns).toBe(0);
  });

  it("returns zero counts for fewer than 2 samples", () => {
    expect(classifyRunsAndLifts([])).toEqual({ estimatedRuns: 0, estimatedLifts: 0, confidence: "low" });
  });
});

function locationSample(overrides: Partial<FilteredLocationSample>): FilteredLocationSample {
  return {
    latitude: 45.4149,
    longitude: 6.6355,
    accuracyMetres: 10,
    altitudeMetres: 1850,
    altitudeAccuracyMetres: 5,
    speedMetresPerSecond: 5,
    headingDegrees: 180,
    timestampMs: Date.now(),
    altitudeSource: "device",
    confidence: "normal",
    rejected: false,
    ...overrides,
  };
}

describe("SkiTracker", () => {
  it("accumulates distance and vertical descent across samples", () => {
    const tracker = new SkiTracker();
    const t0 = Date.now();
    tracker.addSample(locationSample({ latitude: 45.4149, longitude: 6.6355, altitudeMetres: 1850, timestampMs: t0 }));
    tracker.addSample(
      locationSample({ latitude: 45.4145, longitude: 6.6355, altitudeMetres: 1800, timestampMs: t0 + 10_000, speedMetresPerSecond: 8 })
    );
    const snapshot = tracker.snapshot();
    expect(snapshot.distanceMetres).toBeGreaterThan(0);
    expect(snapshot.verticalDescentMetres).toBeGreaterThan(0);
    expect(snapshot.highestAltitudeMetres).toBe(1850);
  });

  it("rejects an implausible one-point top-speed spike", () => {
    const tracker = new SkiTracker();
    const t0 = Date.now();
    tracker.addSample(locationSample({ timestampMs: t0, speedMetresPerSecond: 8 })); // ~29 km/h
    tracker.addSample(locationSample({ timestampMs: t0 + 1000, speedMetresPerSecond: 8 }));
    // A single absurd spike (300+ km/h) with no corroborating neighbour shouldn't become the recorded top speed.
    tracker.addSample(locationSample({ timestampMs: t0 + 2000, speedMetresPerSecond: 120 }));
    const snapshot = tracker.snapshot();
    expect(snapshot.topSpeedKmh).toBeLessThan(200);
  });

  it("resets cleanly", () => {
    const tracker = new SkiTracker();
    tracker.addSample(locationSample({ timestampMs: Date.now() }));
    tracker.reset();
    const snapshot = tracker.snapshot();
    expect(snapshot.distanceMetres).toBe(0);
    expect(snapshot.estimatedRuns).toBe(0);
  });

  it("manual run/lift additions are reflected in the snapshot", () => {
    const tracker = new SkiTracker();
    tracker.addManualRun();
    tracker.addManualLift();
    tracker.addManualLift();
    const snapshot = tracker.snapshot();
    expect(snapshot.estimatedRuns).toBe(1);
    expect(snapshot.estimatedLifts).toBe(2);
  });
});
