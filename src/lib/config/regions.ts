/**
 * The three linked sectors of the Riserva Bianca ski area, Limone Piemonte.
 * Single source of truth for sector names, map framing and colours.
 */
export type RegionId = "limone-sole" | "quota-1400" | "limonetto" | "full";

export interface RegionConfig {
  id: RegionId;
  label: string;
  shortLabel: string;
  /** [minLon, minLat, maxLon, maxLat] */
  bbox: [number, number, number, number];
  /** [lon, lat] */
  center: [number, number];
  defaultZoom: number;
  representativeAltitudeMetres: number;
  accentColor: string;
}

export const REGIONS: Record<RegionId, RegionConfig> = {
  full: { id: "full", label: "Riserva Bianca", shortLabel: "All Limone", bbox: [7.547, 44.151, 7.606, 44.2], center: [7.577, 44.173], defaultZoom: 12.6, representativeAltitudeMetres: 1600, accentColor: "#5EEAD4" },
  "limone-sole": { id: "limone-sole", label: "Limone Sole", shortLabel: "Sole", bbox: [7.576, 44.155, 7.605, 44.199], center: [7.592, 44.176], defaultZoom: 13.2, representativeAltitudeMetres: 1650, accentColor: "#F5A524" },
  "quota-1400": { id: "quota-1400", label: "Quota 1400", shortLabel: "1400", bbox: [7.56, 44.155, 7.592, 44.168], center: [7.571, 44.163], defaultZoom: 13.8, representativeAltitudeMetres: 1400, accentColor: "#38BDF8" },
  limonetto: { id: "limonetto", label: "Limonetto", shortLabel: "Limonetto", bbox: [7.547, 44.151, 7.563, 44.168], center: [7.554, 44.161], defaultZoom: 13.8, representativeAltitudeMetres: 1350, accentColor: "#F472B6" },
};

export const REGION_ORDER: RegionId[] = ["full", "limone-sole", "quota-1400", "limonetto"];
export const FEATURED_REGION_IDS: Exclude<RegionId, "full">[] = ["limone-sole", "quota-1400", "limonetto"];

export function isRegionId(value: unknown): value is RegionId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(REGIONS, value);
}

/** Nearest sector for a [lon, lat] point. */
export function regionForCoordinate([lon, lat]: [number, number]): RegionId {
  const contains = FEATURED_REGION_IDS.filter((id) => {
    const [a, b, c, d] = REGIONS[id].bbox;
    return lon >= a && lon <= c && lat >= b && lat <= d;
  });
  const pool = contains.length ? contains : FEATURED_REGION_IDS;
  const d2 = (id: RegionId) => ((REGIONS[id].center[0] - lon) * 0.717) ** 2 + (REGIONS[id].center[1] - lat) ** 2;
  return pool.reduce((best, id) => (d2(id) < d2(best) ? id : best));
}

/** True within roughly a day's skiing of the mapped area; used to explain "you're not in Limone yet". */
export function isNearLimone([lon, lat]: [number, number]): boolean {
  return lon > 7.5 && lon < 7.65 && lat > 44.12 && lat < 44.24;
}
