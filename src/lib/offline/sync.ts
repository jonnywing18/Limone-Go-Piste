import { getUnsyncedTrackPoints, markTrackPointsSynced, pruneSyncedTrackPoints } from "@/lib/offline/db";
import type { SkiBackend } from "@/lib/backend/types";

export interface SyncResult {
  syncedCount: number;
  syncedAtMs: number;
}

/**
 * Flushes queued track points to the backend, grouped by group id, relying
 * on each point's client_point_id for idempotent upserts server-side so a
 * retried sync never creates duplicates.
 */
export async function syncQueuedTrackPoints(backend: SkiBackend): Promise<SyncResult> {
  const pending = await getUnsyncedTrackPoints();
  if (pending.length === 0) {
    return { syncedCount: 0, syncedAtMs: Date.now() };
  }

  const byGroup = new Map<string, typeof pending>();
  for (const point of pending) {
    const list = byGroup.get(point.groupId) ?? [];
    list.push(point);
    byGroup.set(point.groupId, list);
  }

  const syncedIds: string[] = [];
  for (const [groupId, points] of byGroup) {
    await backend.insertTrackPoints(groupId, points);
    syncedIds.push(...points.map((p) => p.clientPointId));
  }

  await markTrackPointsSynced(syncedIds);
  await pruneSyncedTrackPoints();

  return { syncedCount: syncedIds.length, syncedAtMs: Date.now() };
}
