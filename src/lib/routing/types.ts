import type { RegionId } from "@/lib/config/regions";
import type { EdgeStatus, PisteDifficulty } from "@/types";

export interface GraphNode {
  id: string;
  label: string;
  lon: number;
  lat: number;
  altitude: number;
  region: RegionId;
  connector: boolean;
}

export interface GraphEdge {
  id: string;
  type: "piste" | "lift" | "link";
  liftType?: "gondola" | "cable_car" | "chairlift" | "drag_lift";
  name: string;
  fromNodeId: string;
  toNodeId: string;
  distanceMetres: number;
  durationSeconds: number;
  waitSeconds?: number;
  startAltitudeMetres: number;
  endAltitudeMetres: number;
  difficulty: PisteDifficulty | "lift" | "link";
  region: RegionId;
  crossValley: boolean;
  status: EdgeStatus;
  geometry: [number, number][];
  /** Numbers on the resort's status board that decide whether this is open. */
  statusRefs: string[];
  /** False where the connection exists but its exact line is our estimate. */
  confirmed: boolean;
}

export interface SkiGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}
