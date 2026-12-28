"use client";

import { useEffect, useState } from "react";
import { cacheMetadata, readCachedMetadata } from "@/lib/offline/db";
import { WEATHER_LIMITS } from "@/lib/config/limits";
import { REGIONS, type RegionId } from "@/lib/config/regions";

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

async function fetchFromPhone(region: RegionId): Promise<WeatherData> {
  const [lon, lat] = REGIONS[region].center;
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("current", "temperature_2m,apparent_temperature,wind_speed_10m,weather_code,precipitation");
  url.searchParams.set("elevation", String(REGIONS[region].representativeAltitudeMetres));
  url.searchParams.set("timezone", "auto");
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error("weather_unavailable");
  const { current } = await res.json();
  if (typeof current?.temperature_2m !== "number") throw new Error("weather_unavailable");
  return {
    region, temperatureCelsius: current.temperature_2m, feelsLikeCelsius: current.apparent_temperature, windSpeedKmh: current.wind_speed_10m,
    precipitationMm: current.precipitation, weatherCode: current.weather_code, observedAt: current.time, fetchedAt: new Date().toISOString(),
  };
}

export function useWeather(region: RegionId): WeatherState {
  const [state, setState] = useState<WeatherState>({ data: null, ageMs: null, loading: true, unavailable: false });

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `weather:${region}`;

    async function load() {
      setState((s) => ({ ...s, loading: true }));

      const cached = await readCachedMetadata<WeatherData>(cacheKey).catch(() => null);
      if (cached && Date.now() - cached.cachedAtMs < WEATHER_LIMITS.cacheTtlMs) {
        if (!cancelled) setState({ data: cached.value, ageMs: Date.now() - cached.cachedAtMs, loading: false, unavailable: false });
        return; // fresh enough: don't ask again
      }

      try {
        // Asked from the phone itself. The free weather service limits requests per connection,
        // and a shared server's allowance is usually used up by its other tenants.
        const data = await fetchFromPhone(region).catch(async () => {
          const res = await fetch(`/api/weather?region=${region}`);
          if (!res.ok) throw new Error("weather_unavailable");
          return (await res.json()) as WeatherData;
        });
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
