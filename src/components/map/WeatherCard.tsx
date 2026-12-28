"use client";

import { useWeather } from "@/hooks/useWeather";
import { describeWeatherCode } from "@/lib/weather/describe";
import type { RegionId } from "@/lib/config/regions";

export function WeatherCard({ region }: { region: RegionId }) {
  const weather = useWeather(region);

  if (weather.loading && !weather.data) {
    return <div className="rounded-lg bg-surface-raised/90 px-3 py-2 text-xs text-snow-muted">Loading weather…</div>;
  }

  if (weather.unavailable || !weather.data) {
    return (
      <div className="rounded-lg bg-surface-raised/90 px-3 py-2 text-xs text-snow-muted">Weather unavailable</div>
    );
  }

  const ageMinutes = weather.ageMs != null ? Math.round(weather.ageMs / 60000) : null;

  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface-raised/90 px-3 py-2 text-xs text-snow shadow">
      <span className="text-base font-bold">{Math.round(weather.data.temperatureCelsius)}°C</span>
      <span className="text-snow-muted">{describeWeatherCode(weather.data.weatherCode)}</span>
      <span className="text-snow-faint">·</span>
      <span className="text-snow-muted">Feels {Math.round(weather.data.feelsLikeCelsius)}°</span>
      <span className="text-snow-faint">·</span>
      <span className="text-snow-muted">{Math.round(weather.data.windSpeedKmh)} km/h wind</span>
      <span className="ml-auto text-snow-faint">
        {ageMinutes == null || ageMinutes < 1 ? "just now" : `${ageMinutes}m ago`}
      </span>
    </div>
  );
}
