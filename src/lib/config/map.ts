/**
 * Mapping provider configuration. The style URL is the only thing that
 * changes to switch provider (MapTiler, Mapbox, Google via a compatible
 * style, etc.) — nothing else in the app assumes OpenFreeMap specifically.
 * Custom ski layers (pistes/lifts/POIs/routes/markers) are always drawn and
 * styled independently of whatever basemap style is loaded here.
 */
export const MAP_STYLE_URL =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? "https://tiles.openfreemap.org/styles/liberty";

export const MAP_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL), via OpenSkiMap';

export const PISTE_COLORS: Record<string, string> = {
  green: "#3AA655",
  blue: "#2E7DD1",
  red: "#D0342C",
  black: "#111318",
};

export const LIFT_COLOR = "#7C3AED";
export const ROUTE_COLOR = "#FF7A29";
