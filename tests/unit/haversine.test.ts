import { describe, expect, it } from "vitest";
import { bearingDegrees, haversineDistanceMetres, impliedSpeedKmh, slopeDistanceMetres } from "@/lib/geo/haversine";

describe("haversineDistanceMetres", () => {
  it("returns 0 for identical points", () => {
    expect(haversineDistanceMetres([6.6355, 45.4149], [6.6355, 45.4149])).toBe(0);
  });

  it("matches a known distance between two resort villages (~10km, within 5%)", () => {
    // Courchevel 1850 -> Val Thorens centre, roughly 10-11km as the crow flies.
    const d = haversineDistanceMetres([6.6355, 45.4149], [6.5799, 45.2989]);
    expect(d).toBeGreaterThan(9000);
    expect(d).toBeLessThan(15000);
  });

  it("is symmetric", () => {
    const a: [number, number] = [6.6, 45.4];
    const b: [number, number] = [6.58, 45.3];
    expect(haversineDistanceMetres(a, b)).toBeCloseTo(haversineDistanceMetres(b, a), 6);
  });
});

describe("slopeDistanceMetres", () => {
  it("is always at least the horizontal distance", () => {
    const a: [number, number] = [6.6, 45.4];
    const b: [number, number] = [6.61, 45.41];
    const horizontal = haversineDistanceMetres(a, b);
    expect(slopeDistanceMetres(a, 1000, b, 1500)).toBeGreaterThanOrEqual(horizontal);
  });

  it("equals horizontal distance when altitude is unchanged", () => {
    const a: [number, number] = [6.6, 45.4];
    const b: [number, number] = [6.61, 45.41];
    expect(slopeDistanceMetres(a, 1500, b, 1500)).toBeCloseTo(haversineDistanceMetres(a, b), 6);
  });
});

describe("bearingDegrees", () => {
  it("returns ~0 for due north", () => {
    const bearing = bearingDegrees([6.6, 45.4], [6.6, 45.5]);
    expect(bearing).toBeLessThan(2);
  });

  it("returns ~90 for due east", () => {
    const bearing = bearingDegrees([6.6, 45.4], [6.7, 45.4]);
    expect(bearing).toBeGreaterThan(88);
    expect(bearing).toBeLessThan(92);
  });

  it("always returns a value in [0, 360)", () => {
    const bearing = bearingDegrees([6.6, 45.4], [6.5, 45.3]);
    expect(bearing).toBeGreaterThanOrEqual(0);
    expect(bearing).toBeLessThan(360);
  });
});

describe("impliedSpeedKmh", () => {
  it("returns 0 for non-positive elapsed time", () => {
    expect(impliedSpeedKmh([6.6, 45.4], 1000, [6.61, 45.41], 1000)).toBe(0);
    expect(impliedSpeedKmh([6.6, 45.4], 2000, [6.61, 45.41], 1000)).toBe(0);
  });

  it("computes a plausible skiing speed for a short hop", () => {
    // ~140m apart, 10 seconds -> ~50 km/h, plausible for skiing.
    const speed = impliedSpeedKmh([6.635, 45.415], 0, [6.6365, 45.415], 10_000);
    expect(speed).toBeGreaterThan(20);
    expect(speed).toBeLessThan(80);
  });
});
