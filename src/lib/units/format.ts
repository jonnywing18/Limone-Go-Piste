import type { UnitSystem } from "@/hooks/SessionProvider";

export function formatDistance(metres: number, units: UnitSystem): string {
  if (units === "imperial") {
    const feet = metres * 3.28084;
    if (feet < 1000) return `${Math.round(feet)} ft`;
    return `${(feet / 5280).toFixed(1)} mi`;
  }
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

export function formatAltitude(metres: number, units: UnitSystem): string {
  if (units === "imperial") return `${Math.round(metres * 3.28084)} ft`;
  return `${Math.round(metres)} m`;
}

export function formatSpeed(kmh: number, units: UnitSystem): string {
  if (units === "imperial") return `${Math.round(kmh * 0.621371)} mph`;
  return `${Math.round(kmh)} km/h`;
}
