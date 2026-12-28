import { beforeEach, describe, expect, it } from "vitest";
import { getUnsyncedTrackPoints, markTrackPointsSynced, queueTrackPoint } from "@/lib/offline/db";
import "fake-indexeddb/auto";

function point(clientPointId: string, overrides: Partial<Parameters<typeof queueTrackPoint>[1]> = {}) {
  return {
    latitude: 45.4149,
    longitude: 6.6355,
    altitudeMetres: 1850,
    speedKmh: 20,
    accuracyMetres: 10,
    recordedAtMs: Date.now(),
    clientPointId,
    ...overrides,
  };
}

describe("offline track-point queue", () => {
  beforeEach(async () => {
    // Each test gets a clean slate by draining anything left from a previous run.
    const pending = await getUnsyncedTrackPoints();
    await markTrackPointsSynced(pending.map((p) => p.clientPointId));
  });

  it("queues a point and returns it as unsynced", async () => {
    await queueTrackPoint("group-1", point("p1"));
    const pending = await getUnsyncedTrackPoints();
    expect(pending.some((p) => p.clientPointId === "p1")).toBe(true);
  });

  it("re-queuing the same client_point_id overwrites rather than duplicates", async () => {
    await queueTrackPoint("group-1", point("p2", { latitude: 45.0 }));
    await queueTrackPoint("group-1", point("p2", { latitude: 45.5 }));
    const pending = await getUnsyncedTrackPoints();
    const matches = pending.filter((p) => p.clientPointId === "p2");
    expect(matches).toHaveLength(1);
    expect(matches[0].latitude).toBe(45.5);
  });

  it("marking points synced removes them from the unsynced set", async () => {
    await queueTrackPoint("group-1", point("p3"));
    await markTrackPointsSynced(["p3"]);
    const pending = await getUnsyncedTrackPoints();
    expect(pending.some((p) => p.clientPointId === "p3")).toBe(false);
  });
});
