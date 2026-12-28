import { ROUTE_LIMITS } from "@/lib/config/limits";

export interface EtaRangeMinutes {
  low: number;
  high: number;
}

/**
 * Converts a raw estimate (seconds) into a rounded minute range so the UI
 * never presents false precision. Rounds outward to 5-minute increments and
 * guarantees a minimum spread so a 6-minute trip doesn't read as "6-6 min".
 */
export function etaRangeMinutes(totalSeconds: number): EtaRangeMinutes {
  const baseMinutes = totalSeconds / 60;
  const uncertainty = ROUTE_LIMITS.etaUncertaintyFraction;

  const rawLow = baseMinutes * (1 - uncertainty);
  const rawHigh = baseMinutes * (1 + uncertainty);

  const low = Math.max(5, Math.floor(rawLow / 5) * 5);
  let high = Math.max(low + 10, Math.ceil(rawHigh / 5) * 5);

  if (high - low < 10) high = low + 10;

  return { low, high };
}

export function formatEtaRange(range: EtaRangeMinutes): string {
  return `${range.low}–${range.high} min`;
}
