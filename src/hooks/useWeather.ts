"use client";

import { useEffect, useState } from "react";
import { cacheMetadata, readCachedMetadata } from "@/lib/offline/db";
import { WEATHER_LIMITS } from "@/lib/config/limits";
import type { RegionId } from "@/lib/config/regions";

export interface WeatherData {
  region: RegionId;
  temperatureCelsius: number;
  feelsLikeCelsius: number;
  windSpeedKmh: number;
  precipitationMm: number;
  weatherCode: number;
  observedAt: string;
  fetchedAt: string;
}

export interface WeatherState {
  data: WeatherData | null;
  ageMs: number | null;
  loading: boolean;
  unavailable: boolean;
}

export function useWeather(region: RegionId): WeatherState {
  const [state, setState] = useState<WeatherState>({ data: null, ageMs: null, loading: true, unavailable: false });

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `weather:${region}`;

    async function load() {
      setState((s) => ({ ...s, loading: true }));

      const cached = await readCachedMetadata<WeatherData>(cacheKey).catch(() => null);
      if (cached && Date.now() - cached.cachedAtMs < WEATHER_LIMITS.cacheTtlMs && !cancelled) {
        setState({ data: cached.value, ageMs: Date.now() - cached.cachedAtMs, loading: false, unavailable: false });
      }

      try {
        const res = await fetch(`/api/weather?region=${region}`);
        if (!res.ok) throw new Error("weather_unavailable");
        const data = (await res.json()) as WeatherData;
        await cacheMetadata(cacheKey, data);
        if (!cancelled) setState({ data, ageMs: 0, loading: false, unavailable: false });
      } catch {
        if (cancelled) return;
        if (cached) {
          setState({ data: cached.value, ageMs: Date.now() - cached.cachedAtMs, loading: false, unavailable: false });
        } else {
          setState({ data: null, ageMs: null, loading: false, unavailable: true });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [region]);

  return state;
}
