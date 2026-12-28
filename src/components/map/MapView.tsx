"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  MapLibreMap,
  Marker,
  AttributionControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { MAP_ATTRIBUTION, MAP_STYLE_URL, LIFT_COLOR, PISTE_COLORS, ROUTE_COLOR } from "@/lib/config/map";
import { pisteFeatureCollection, liftFeatureCollection, poiFeatureCollection } from "@/lib/data/snapshot";
import { REGIONS } from "@/lib/config/regions";
import { freshnessState } from "@/lib/geo/freshness";
import type { RegionId } from "@/lib/config/regions";
import type { MemberLocation } from "@/types";

export interface MapFriend {
  location: MemberLocation;
  displayName: string;
  markerColor: string;
  isSelf: boolean;
}

interface MapViewProps {
  region: RegionId;
  friends: MapFriend[];
  selectedUserId?: string | null;
  onSelectFriend?: (userId: string) => void;
  onSelectPoi?: (poiId: string) => void;
  routeGeoJson?: GeoJSON.Feature<GeoJSON.LineString> | null;
  meetingPoiId?: string | null;
  statuses?: Record<string, "open" | "closed"> | null;
}

/**
 * Zero-network fallback basemap. If the configured remote style (OpenFreeMap
 * or another provider) can't be reached — no tile/style requests at all —
 * we still need our own ski layers and friend markers to render, per the
 * poor-signal requirement that essential map data stays usable offline.
 */
const BLANK_STYLE = {
  version: 8 as const,
  sources: {},
  layers: [{ id: "background", type: "background" as const, paint: { "background-color": "#0b0f14" } }],
};

const STYLE_LOAD_TIMEOUT_MS = 12_000;

const POI_COLORS: Record<string, string> = {
  restaurant: "#F5A524",
  bar: "#F472B6",
  mountain_restaurant: "#FBBF24",
  cafe: "#A78BFA",
  major_lift_station: "#C9A7FF",
  meeting_point: "#5EEAD4",
};

export function MapView({ region, friends, selectedUserId, onSelectFriend, onSelectPoi, routeGeoJson, meetingPoiId, statuses }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const [loadError, setLoadError] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  /** Goes up each time a background loads, because that clears our own layers and they need refilling. */
  const [ready, setReady] = useState(0);

  // Initial map construction — runs once.
  useEffect(() => {
    if (!containerRef.current) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    const initialRegion = REGIONS[region];
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: BLANK_STYLE,
        center: initialRegion.center,
        zoom: initialRegion.defaultZoom,
        pitch: 0,
        attributionControl: false,
      });
    } catch {
      // A browser with graphics switched off can't draw the map. The rest of the app must still work.
      queueMicrotask(() => setMapFailed(true));
      return;
    }
    mapRef.current = map;

    map.addControl(new AttributionControl({ compact: true, customAttribution: MAP_ATTRIBUTION }), "bottom-right");

    // Our own pistes and lifts are drawn straight away. The background joins them if and when it loads.
    let gone = false;
    fetch(MAP_STYLE_URL, { signal: AbortSignal.timeout(STYLE_LOAD_TIMEOUT_MS) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((style) => { if (!gone) map.setStyle(style, { diff: false }); })
      .catch(() => { if (!gone) setLoadError(true); });

    function setupLayers() {
      if (map.getSource("piste-lines")) return;
      map.addSource("piste-lines", { type: "geojson", data: pisteFeatureCollection });
      map.addSource("lift-lines", { type: "geojson", data: liftFeatureCollection });
      map.addSource("poi-points", { type: "geojson", data: poiFeatureCollection });
      map.addSource("route-line", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

      map.addLayer({
        id: "piste-casing",
        type: "line",
        source: "piste-lines",
        paint: { "line-color": "#ffffff", "line-width": 6, "line-opacity": ["case", ["==", ["get", "state"], "closed"], 0.25, 0.85] },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "piste-lines",
        type: "line",
        source: "piste-lines",
        paint: {
          "line-color": ["match", ["get", "difficulty"], "green", PISTE_COLORS.green, "blue", PISTE_COLORS.blue, "red", PISTE_COLORS.red, "black", PISTE_COLORS.black, "#999"],
          "line-width": 3.5,
          "line-opacity": ["case", ["==", ["get", "state"], "closed"], 0.25, 1],
        },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "lift-lines",
        type: "line",
        source: "lift-lines",
        paint: { "line-color": LIFT_COLOR, "line-width": 3, "line-dasharray": [1, 1.2], "line-opacity": ["case", ["==", ["get", "state"], "closed"], 0.3, 1] },
        layout: { "line-cap": "round" },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route-line",
        paint: { "line-color": ROUTE_COLOR, "line-width": 5.5, "line-opacity": 0.95 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "poi-points",
        type: "circle",
        source: "poi-points",
        paint: {
          "circle-radius": 6,
          "circle-color": [
            "match",
            ["get", "type"],
            "restaurant", POI_COLORS.restaurant,
            "bar", POI_COLORS.bar,
            "mountain_restaurant", POI_COLORS.mountain_restaurant,
            "cafe", POI_COLORS.cafe,
            "major_lift_station", POI_COLORS.major_lift_station,
            "meeting_point", POI_COLORS.meeting_point,
            "#ffffff",
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#0b0f14",
        },
      });

      if (map.getStyle().glyphs) {
        const font = ["Noto Sans Bold"];
        map.addLayer({
          id: "piste-numbers", type: "symbol", source: "piste-lines", filter: ["has", "ref"], minzoom: 12.8,
          layout: { "symbol-placement": "line-center", "text-field": ["coalesce", ["slice", ["get", "ref"], 0, 3], ""], "text-size": 12, "text-font": font, "text-rotation-alignment": "viewport" },
          paint: { "text-color": "#111318", "text-halo-color": "#ffffff", "text-halo-width": 2 },
        });
        map.addLayer({
          id: "lift-names", type: "symbol", source: "lift-lines", minzoom: 13,
          layout: { "symbol-placement": "line-center", "text-field": ["get", "name"], "text-size": 11, "text-font": font, "text-offset": [0, -0.9] },
          paint: { "text-color": "#4C2A85", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
        });
        map.addLayer({
          id: "poi-names", type: "symbol", source: "poi-points", minzoom: 13.5,
          layout: { "text-field": ["get", "name"], "text-size": 11, "text-font": font, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true },
          paint: { "text-color": "#111318", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
        });
      }

      setReady((n) => n + 1);
    }

    map.on("style.load", setupLayers);
    map.on("idle", () => {
      // Lets the tests prove the pistes are on screen, not just that nothing crashed.
      if (map.getLayer("piste-lines")) map.getContainer().dataset.pistesDrawn = String(map.queryRenderedFeatures({ layers: ["piste-lines"] }).length);
      const [sw, ne] = map.getBounds().toArray();
      map.getContainer().dataset.view = [...sw, ...ne].join(",");
    });
    map.on("click", "poi-points", (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const id = feature?.properties?.id;
      if (id && onSelectPoi) onSelectPoi(id);
    });
    map.on("mouseenter", "poi-points", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "poi-points", () => (map.getCanvas().style.cursor = ""));

    const markers = markersRef.current;
    return () => {
      gone = true;
      markers.forEach((m) => m.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Region changes -> fly to new bounds.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const cfg = REGIONS[region];
    mapRef.current.fitBounds(
      [
        [cfg.bbox[0], cfg.bbox[1]],
        [cfg.bbox[2], cfg.bbox[3]],
      ],
      { padding: { top: 190, bottom: 215, left: 24, right: 24 }, duration: 800 }
    );
    // Only when the sector changes: a background arriving late must not move the map under you.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, ready > 0]);

  // Fade whatever the resort lists as closed.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const mark = <G extends GeoJSON.Geometry, T extends { statusRefs: string[] }>(fc: GeoJSON.FeatureCollection<G, T>) => ({
      ...fc,
      features: fc.features.map((f) => {
        const known = f.properties.statusRefs.map((r) => statuses?.[r]).filter(Boolean);
        return { ...f, properties: { ...f.properties, state: known.length && !known.includes("open") ? "closed" : "usable" } };
      }),
    });
    (mapRef.current.getSource("piste-lines") as GeoJSONSource | undefined)?.setData(mark(pisteFeatureCollection));
    (mapRef.current.getSource("lift-lines") as GeoJSONSource | undefined)?.setData(mark(liftFeatureCollection));
  }, [statuses, ready]);

  // Route geometry updates.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const source = mapRef.current.getSource("route-line") as GeoJSONSource | undefined;
    source?.setData(
      routeGeoJson ? { type: "FeatureCollection", features: [routeGeoJson] } : { type: "FeatureCollection", features: [] }
    );
  }, [routeGeoJson, ready]);

  // Friend / self markers.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;
    const seen = new Set<string>();

    for (const friend of friends) {
      seen.add(friend.location.userId);
      const fresh = friend.isSelf ? "live" : freshnessState(friend.location.updatedAtMs);
      const existing = markersRef.current.get(friend.location.userId);
      existing?.remove();
      const el = buildMarkerElement(friend, fresh, friend.location.userId === selectedUserId);

      const marker = new Marker({ element: el, anchor: "center" })
        .setLngLat([friend.location.longitude, friend.location.latitude])
        .addTo(map);
      if (onSelectFriend) {
        el.addEventListener("click", () => onSelectFriend(friend.location.userId));
      }
      markersRef.current.set(friend.location.userId, marker);
    }

    for (const [id, marker] of markersRef.current) {
      if (!seen.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }
  }, [friends, ready, selectedUserId, onSelectFriend]);

  // Meeting-point highlight.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;
    if (!map.getLayer("poi-points")) return;
    map.setPaintProperty("poi-points", "circle-radius", ["case", ["==", ["get", "id"], meetingPoiId ?? ""], 10, 6]);
  }, [meetingPoiId, ready]);

  function recentre() {
    if (!mapRef.current) return;
    const self = friends.find((f) => f.isSelf);
    if (self) {
      mapRef.current.flyTo({ center: [self.location.longitude, self.location.latitude], zoom: 15 });
    } else {
      const cfg = REGIONS[region];
      mapRef.current.flyTo({ center: cfg.center, zoom: cfg.defaultZoom });
    }
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" role="application" aria-label="Ski area map" />
      {mapFailed && (
        <p role="alert" className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-lg bg-surface-raised p-4 text-center text-sm">
          This browser can&apos;t draw the map. Open GoPiste in Safari or Chrome. You can still find friends by tapping their names below.
        </p>
      )}
      {loadError && !mapFailed && (
        <div className="absolute left-3 top-48 rounded-full bg-surface-raised/90 px-3 py-1.5 text-xs text-snow-muted">
          Background map unavailable
        </div>
      )}
      <button
        type="button"
        onClick={recentre}
        aria-label="Re-centre map on my location"
        className="touch-target absolute bottom-56 right-3 z-10 flex items-center justify-center rounded-full bg-surface-raised text-snow shadow-lg"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth={2} />
        </svg>
      </button>
    </div>
  );
}

function buildMarkerElement(friend: MapFriend, freshness: "live" | "stale" | "offline", selected: boolean): HTMLDivElement {
  const el = document.createElement("div");
  el.style.zIndex = friend.isSelf ? "1" : "2"; // a friend standing next to you stays tappable
  el.dataset.lngLat = `${friend.location.longitude},${friend.location.latitude}`;
  el.style.width = "40px";
  el.style.height = "40px";
  el.style.borderRadius = "9999px";
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.fontSize = "13px";
  el.style.fontWeight = "700";
  el.style.color = "#0b0f14";
  el.style.background = friend.markerColor;
  el.style.border = selected ? "3px solid #F5F7FA" : "2px solid rgba(11,15,20,0.6)";
  el.style.boxShadow = freshness === "live" ? `0 0 0 6px ${hexToRgba(friend.markerColor, 0.28)}` : "0 2px 6px rgba(0,0,0,0.4)";
  el.style.opacity = freshness === "offline" ? "0.45" : freshness === "stale" ? "0.7" : "1";
  el.style.cursor = "pointer";
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute(
    "aria-label",
    `${friend.displayName}${friend.isSelf ? " (you)" : ""} — ${freshness}${
      friend.location.headingDegrees != null ? `, heading ${Math.round(friend.location.headingDegrees)} degrees` : ""
    }`
  );
  el.textContent = initials(friend.displayName);

  if (friend.location.headingDegrees != null && (friend.location.speedKmh ?? 0) > 2) {
    const arrow = document.createElement("div");
    arrow.style.position = "absolute";
    arrow.style.top = "-9px";
    arrow.style.left = "50%";
    arrow.style.width = "0";
    arrow.style.height = "0";
    arrow.style.borderLeft = "5px solid transparent";
    arrow.style.borderRight = "5px solid transparent";
    arrow.style.borderBottom = `8px solid ${friend.markerColor}`;
    arrow.style.transform = `translateX(-50%) rotate(${friend.location.headingDegrees}deg)`;
    arrow.style.transformOrigin = "50% 24px";
    // Never set `position` on the marker itself: the map library places it, and overriding that shifts everyone.
    el.appendChild(arrow);
  }

  return el;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const bigint = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
