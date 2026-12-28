"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RawLocationSample } from "@/types";

export type GeolocationStatus = "idle" | "requesting" | "granted" | "denied" | "unavailable";

export interface GeolocationState {
  status: GeolocationStatus;
  lastSample: RawLocationSample | null;
  errorMessage: string | null;
  requestPermission: () => void;
  stop: () => void;
}

const OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 };
/** Phones go quiet when you stand still, so ask again to keep your marker live. */
const NUDGE_MS = 20_000;

function toRawSample(pos: GeolocationPosition): RawLocationSample {
  const c = pos.coords;
  return {
    latitude: c.latitude, longitude: c.longitude, accuracyMetres: c.accuracy, altitudeMetres: c.altitude, altitudeAccuracyMetres: c.altitudeAccuracy,
    speedMetresPerSecond: c.speed != null && Number.isFinite(c.speed) && c.speed >= 0 ? c.speed : null, headingDegrees: c.heading != null && Number.isFinite(c.heading) && c.heading >= 0 ? c.heading : null, timestampMs: pos.timestamp,
  };
}

/** Continuous GPS while the app is on screen, restarting itself after the phone has been locked. */
export function useGeolocation(onSample?: (sample: RawLocationSample) => void): GeolocationState {
  const [status, setStatus] = useState<GeolocationStatus>("idle");
  const [lastSample, setLastSample] = useState<RawLocationSample | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);
  const wanted = useRef(false);
  const hadFix = useRef(false);
  const lastAt = useRef(0);
  const callback = useRef(onSample);
  useEffect(() => { callback.current = onSample; }, [onSample]);

  const receive = useCallback((pos: GeolocationPosition) => {
    if (!wanted.current) return;
    hadFix.current = true;
    lastAt.current = Date.now();
    setStatus("granted");
    setErrorMessage(null);
    const sample = toRawSample(pos);
    setLastSample(sample);
    callback.current?.(sample);
  }, []);

  const clear = useCallback(() => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const watch = useCallback(() => {
    clear();
    watchId.current = navigator.geolocation.watchPosition(receive, (err) => {
      if (err.code === err.PERMISSION_DENIED) {
        wanted.current = false;
        setStatus("denied");
        setErrorMessage("Location is blocked for this site. Allow it in your phone's browser settings, then reload.");
        return;
      }
      if (!hadFix.current) setStatus("unavailable");
      setErrorMessage("No GPS signal yet. It will keep trying.");
    }, OPTIONS);
  }, [clear, receive]);

  const requestPermission = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      setErrorMessage("This browser doesn't support location.");
      return;
    }
    wanted.current = true;
    if (!hadFix.current) setStatus("requesting");
    watch();
  }, [watch]);

  const stop = useCallback(() => {
    wanted.current = false;
    if (typeof navigator !== "undefined" && navigator.geolocation) clear();
  }, [clear]);

  useEffect(() => {
    const resume = () => { if (document.visibilityState === "visible" && wanted.current) watch(); };
    const nudge = setInterval(() => {
      if (wanted.current && hadFix.current && document.visibilityState === "visible" && Date.now() - lastAt.current > NUDGE_MS - 2000)
        navigator.geolocation.getCurrentPosition(receive, () => {}, { ...OPTIONS, maximumAge: 0 });
    }, NUDGE_MS);
    document.addEventListener("visibilitychange", resume);
    return () => { document.removeEventListener("visibilitychange", resume); clearInterval(nudge); };
  }, [receive, watch]);

  useEffect(() => stop, [stop]);

  return { status, lastSample, errorMessage, requestPermission, stop };
}
