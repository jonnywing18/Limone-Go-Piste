/**
 * Loader for the committed ski-data snapshot produced by
 * `npm run data:refresh` (data-pipeline/scripts/build-limone.ts).
 * Runtime never depends on a live Overpass request — everything here is a
 * static import of the checked-in JSON snapshot.
 */
import pistesRaw from "../../../data-pipeline/snapshot/pistes.json";
import liftsRaw from "../../../data-pipeline/snapshot/lifts.json";
import poisRaw from "../../../data-pipeline/snapshot/pois.json";
import graphRaw from "../../../data-pipeline/snapshot/graph.json";
import metaRaw from "../../../data-pipeline/snapshot/meta.json";
import type { SkiGraph } from "@/lib/routing/types";
import type { RegionId } from "@/lib/config/regions";
import type { PisteDifficulty } from "@/types";

export interface PisteFeatureProperties {
  id: string;
  name: string;
  difficulty: PisteDifficulty;
  region: RegionId;
  ref: string | null;
  statusRefs: string[];
  confirmed: boolean;
  distanceMetres: number;
  source: string;
  lastVerified: string;
}

export interface LiftFeatureProperties {
  id: string;
  name: string;
  ref: string;
  liftType: string;
  region: RegionId;
  statusRefs: string[];
  baseElevationMetres: number;
  topElevationMetres: number;
  distanceMetres: number;
  source: string;
  lastVerified: string;
}

export interface PoiFeatureProperties {
  id: string;
  name: string;
  type:
    | "restaurant"
    | "bar"
    | "mountain_restaurant"
    | "cafe"
    | "major_lift_station"
    | "meeting_point";
  altitudeMetres: number;
  region: RegionId;
  description: string;
  suitableMeetingPoint: boolean;
  nodeId: string;
  source: string;
}

export const pisteFeatureCollection = pistesRaw as GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  PisteFeatureProperties
>;
export const liftFeatureCollection = liftsRaw as GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  LiftFeatureProperties
>;
export const poiFeatureCollection = poisRaw as GeoJSON.FeatureCollection<
  GeoJSON.Point,
  PoiFeatureProperties
>;
export const skiGraph = graphRaw as unknown as SkiGraph;
export const snapshotMeta = metaRaw as {
  generatedAt: string;
  source: string;
  lastVerified: string;
  counts: Record<string, number>;
};

export const pois = poiFeatureCollection.features.map((f) => f.properties);
