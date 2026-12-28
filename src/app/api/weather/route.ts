import { NextRequest, NextResponse } from "next/server";
import { REGIONS, isRegionId } from "@/lib/config/regions";

export const dynamic = "force-dynamic";

interface OpenMeteoResponse {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    wind_speed_10m: number;
    weather_code: number;
    precipitation: number;
    time: string;
  };
}

/**
 * Server-side weather adapter. Uses Open-Meteo (no API key required) as the
 * default provider; the response shape returned to the client is adapter-
 * neutral so a different provider could be swapped in behind this route
 * without changing WeatherCard. Never blocks map load — the client treats
 * any failure here as "weather unavailable".
 */
export async function GET(request: NextRequest) {
  const regionParam = request.nextUrl.searchParams.get("region");
  const region = isRegionId(regionParam) ? regionParam : "full";
  const [lon, lat] = REGIONS[region].center;

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(lat));
    url.searchParams.set("longitude", String(lon));
    url.searchParams.set(
      "current",
      "temperature_2m,apparent_temperature,wind_speed_10m,weather_code,precipitation"
    );
    // Forecast for skiing height rather than the valley floor.
    url.searchParams.set("elevation", String(REGIONS[region].representativeAltitudeMetres));
    url.searchParams.set("timezone", "auto");

    const res = await fetch(url, { next: { revalidate: 1200 } });
    if (!res.ok) throw new Error(`Upstream weather provider responded ${res.status}`);
    const data = (await res.json()) as OpenMeteoResponse;

    return NextResponse.json({
      region,
      temperatureCelsius: data.current.temperature_2m,
      feelsLikeCelsius: data.current.apparent_temperature,
      windSpeedKmh: data.current.wind_speed_10m,
      precipitationMm: data.current.precipitation,
      weatherCode: data.current.weather_code,
      observedAt: data.current.time,
      fetchedAt: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ error: "weather_unavailable" }, { status: 502 });
  }
}
