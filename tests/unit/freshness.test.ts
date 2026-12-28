import { describe, expect, it } from "vitest";
import { describeLastUpdated, freshnessState } from "@/lib/geo/freshness";

describe("freshnessState", () => {
  const now = Date.now();

  it("is live within the live threshold", () => {
    expect(freshnessState(now - 10_000, now)).toBe("live");
  });

  it("is stale between the live and stale thresholds", () => {
    expect(freshnessState(now - 60_000, now)).toBe("stale");
  });

  it("is offline beyond the stale threshold", () => {
    expect(freshnessState(now - 400_000, now)).toBe("offline");
  });

  it("treats the exact live boundary as still live", () => {
    expect(freshnessState(now - 30_000, now)).toBe("live");
  });
});

describe("describeLastUpdated", () => {
  const now = Date.now();

  it("describes a very recent update as 'just now'", () => {
    expect(describeLastUpdated(now - 2000, now)).toBe("just now");
  });

  it("describes seconds-scale ages in seconds", () => {
    expect(describeLastUpdated(now - 45_000, now)).toMatch(/45s ago/);
  });

  it("describes minute-scale ages in minutes", () => {
    expect(describeLastUpdated(now - 5 * 60_000, now)).toMatch(/5 mins? ago/);
  });

  it("describes hour-scale ages in hours", () => {
    expect(describeLastUpdated(now - 2 * 3600_000, now)).toMatch(/2 hours? ago/);
  });
});
