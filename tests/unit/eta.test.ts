import { describe, expect, it } from "vitest";
import { etaRangeMinutes, formatEtaRange } from "@/lib/routing/eta";

describe("etaRangeMinutes", () => {
  it("never presents a single-minute point estimate", () => {
    const { low, high } = etaRangeMinutes(600); // 10 minutes raw
    expect(high).toBeGreaterThan(low);
    expect(high - low).toBeGreaterThanOrEqual(10);
  });

  it("produces a wider range for longer trips while keeping low < high", () => {
    const short = etaRangeMinutes(300);
    const long = etaRangeMinutes(3600);
    expect(long.low).toBeGreaterThan(short.low);
    expect(long.high).toBeGreaterThan(short.high);
  });

  it("never returns a negative or zero low bound", () => {
    const { low } = etaRangeMinutes(30);
    expect(low).toBeGreaterThanOrEqual(5);
  });

  it("formats as a rounded 'low–high min' string", () => {
    const range = etaRangeMinutes(1200);
    expect(formatEtaRange(range)).toMatch(/^\d+–\d+ min$/);
  });
});
