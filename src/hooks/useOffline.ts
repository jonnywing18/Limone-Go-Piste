"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { syncQueuedTrackPoints } from "@/lib/offline/sync";
import type { SkiBackend } from "@/lib/backend/types";

export interface OfflineState {
  isOnline: boolean;
  lastSyncAtMs: number | null;
  syncing: boolean;
  syncNow: () => Promise<void>;
}

/** Tracks connectivity, syncs the queued track-point backlog on reconnect, and exposes a manual trigger. */
export function useOffline(backend: SkiBackend): OfflineState {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [lastSyncAtMs, setLastSyncAtMs] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const backendRef = useRef(backend);
  useEffect(() => {
    backendRef.current = backend;
  }, [backend]);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncing(true);
    try {
      const result = await syncQueuedTrackPoints(backendRef.current);
      setLastSyncAtMs(result.syncedAtMs);
    } catch {
      // Sync failures are expected on flaky mountain connections — the queue just retries next time.
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    // Deferred a tick so the initial sync's setState calls aren't synchronous
    // within this effect's own execution.
    queueMicrotask(() => void syncNow());

    const interval = setInterval(() => void syncNow(), 30_000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(interval);
    };
  }, [syncNow]);

  return { isOnline, lastSyncAtMs, syncing, syncNow };
}
