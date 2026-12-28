import { describe, expect, it } from "vitest";
import { SkiTracker } from "@/lib/stats/tracker";
import type { FilteredLocationSample } from "@/types";

const sample = (i: number): FilteredLocationSample => ({ latitude: 44.17 - i * 0.00005, longitude: 7.58, accuracyMetres: 6, altitudeMetres: 2000 - i, altitudeAccuracyMetres: 6, speedMetresPerSecond: 5.5, headingDegrees: 180, timestampMs: 1_800_000_000_000 + i * 1000, altitudeSource: "device", confidence: "normal" });

describe("a day's stats", () => {
  it("counts a steady descent sampled every second", () => {
    const t = new SkiTracker();
    for (let i = 0; i < 400; i++) t.addSample(sample(i));
    expect(t.snapshot().verticalDescentMetres).toBeGreaterThan(380);
    expect(t.snapshot().verticalDescentMetres).toBeLessThan(405);
  });
  it("survives a page reload", () => {
    const a = new SkiTracker();
    for (let i = 0; i < 200; i++) a.addSample(sample(i));
    const b = new SkiTracker();
    expect(b.restore(a.serialise())).toBe(true);
    for (let i = 200; i < 400; i++) { a.addSample(sample(i)); b.addSample(sample(i)); }
    expect(b.snapshot()).toEqual(a.snapshot());
    expect(b.restore("nonsense")).toBe(false);
  });
});
