import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { TrackPointInput } from "@/lib/backend/types";

interface GetPisteDB extends DBSchema {
  "track-point-queue": {
    key: string; // clientPointId
    value: TrackPointInput & { groupId: string; queuedAtMs: number; synced: boolean };
  };
  "cached-metadata": {
    key: string;
    value: { key: string; value: unknown; cachedAtMs: number };
  };
}

const DB_NAME = "get-piste";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<GetPisteDB>> | null = null;

function getDb(): Promise<IDBPDatabase<GetPisteDB>> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
  }
  if (!dbPromise) {
    dbPromise = openDB<GetPisteDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("track-point-queue")) {
          db.createObjectStore("track-point-queue", { keyPath: "clientPointId" });
        }
        if (!db.objectStoreNames.contains("cached-metadata")) {
          db.createObjectStore("cached-metadata", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

/** Queues a track point for later sync. Idempotent: re-queuing the same clientPointId overwrites, never duplicates. */
export async function queueTrackPoint(groupId: string, point: TrackPointInput): Promise<void> {
  const db = await getDb();
  await db.put("track-point-queue", {
    ...point,
    groupId,
    queuedAtMs: Date.now(),
    synced: false,
  });
}

export async function getUnsyncedTrackPoints(): Promise<(TrackPointInput & { groupId: string })[]> {
  const db = await getDb();
  const all = await db.getAll("track-point-queue");
  return all.filter((p) => !p.synced);
}

export async function markTrackPointsSynced(clientPointIds: string[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("track-point-queue", "readwrite");
  for (const id of clientPointIds) {
    const existing = await tx.store.get(id);
    if (existing) await tx.store.put({ ...existing, synced: true });
  }
  await tx.done;
}

/** Prunes points already confirmed synced, keeping the queue small over a long ski day. */
export async function pruneSyncedTrackPoints(olderThanMs = 10 * 60 * 1000): Promise<void> {
  const db = await getDb();
  const all = await db.getAll("track-point-queue");
  const cutoff = Date.now() - olderThanMs;
  const tx = db.transaction("track-point-queue", "readwrite");
  for (const p of all) {
    if (p.synced && p.queuedAtMs < cutoff) await tx.store.delete(p.clientPointId);
  }
  await tx.done;
}

export async function cacheMetadata(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put("cached-metadata", { key, value, cachedAtMs: Date.now() });
}

export async function readCachedMetadata<T>(key: string): Promise<{ value: T; cachedAtMs: number } | null> {
  const db = await getDb();
  const row = await db.get("cached-metadata", key);
  if (!row) return null;
  return { value: row.value as T, cachedAtMs: row.cachedAtMs };
}
