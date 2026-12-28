import { describe, expect, it } from "vitest";
import { applyPrivacyRadius, rotationEpoch } from "@/lib/geo/privacy";
import { haversineDistanceMetres } from "@/lib/geo/haversine";

describe("applyPrivacyRadius", () => {
  const truePosition = { lon: 6.6355, lat: 45.4149 };

  it("returns the true position unchanged when radius is 0", () => {
    expect(applyPrivacyRadius("user-1", truePosition, 0)).toEqual(truePosition);
  });

  it("offsets the position within the configured radius", () => {
    const now = Date.now();
    const fuzzed = applyPrivacyRadius("user-1", truePosition, 50, now);
    const distance = haversineDistanceMetres([truePosition.lon, truePosition.lat], [fuzzed.lon, fuzzed.lat]);
    expect(distance).toBeLessThanOrEqual(50);
  });

  it("is stable for the same user within the same rotation epoch", () => {
    const now = Date.now();
    const a = applyPrivacyRadius("user-1", truePosition, 50, now);
    const b = applyPrivacyRadius("user-1", truePosition, 50, now + 1000);
    expect(a).toEqual(b);
  });

  it("produces a different offset for a different user (not a single shared bias)", () => {
    const now = Date.now();
    const a = applyPrivacyRadius("user-1", truePosition, 50, now);
    const b = applyPrivacyRadius("user-2", truePosition, 50, now);
    expect(a).not.toEqual(b);
  });

  it("rotates to a new epoch after the configured interval", () => {
    const epoch1 = rotationEpoch(0);
    const epoch2 = rotationEpoch(10 * 60 * 1000);
    expect(epoch2).toBeGreaterThan(epoch1);
  });
});
