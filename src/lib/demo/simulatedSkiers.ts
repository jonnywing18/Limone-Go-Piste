import { graphIndex } from "@/lib/routing/graphInstance";
import { findPath, COST_FUNCTIONS } from "@/lib/routing/astar";
import { nearestNode } from "@/lib/routing/snapping";
import type { Ability } from "@/types";

export interface SimulatedSkierDef {
  id: string;
  displayName: string;
  ability: Ability;
  markerColor: string;
  /** Ordered graph-node path the skier loops around. */
  path: string[];
  startIndex: number;
}

const P = {
  village: [7.5830181, 44.1974851], soleBase: [7.5879789, 44.1806038], soleTop: [7.5968193, 44.1728139], pancaniBase: [7.5852606, 44.1741171], pancaniTop: [7.5959688, 44.1558472],
  base1400: [7.5720622, 44.1658332], cabanairaTop: [7.5908424, 44.1594708], morelTop: [7.5617858, 44.1662634], limonettoBase: [7.5536363, 44.1668364],
} as const;

/** Turns places on the mountain into a connected ski-and-lift loop. */
function loop(...stops: (keyof typeof P)[]): string[] {
  const ids = stops.map((s) => nearestNode(graphIndex, { lon: P[s][0], lat: P[s][1] }).node.id);
  const path = [ids[0]];
  for (let i = 1; i < ids.length; i++) {
    const leg = findPath(graphIndex, ids[i - 1], ids[i], COST_FUNCTIONS.quickest, { ability: "expert", excludeClosed: false });
    if (!leg) throw new Error(`Demo loop has no way from ${stops[i - 1]} to ${stops[i]}`);
    path.push(...leg.edges.map((e) => e.toNodeId));
  }
  return path;
}

export const SIMULATED_SKIERS: SimulatedSkierDef[] = [
  { id: "demo-sam", displayName: "Sam", ability: "intermediate", markerColor: "#38BDF8", path: loop("soleBase", "soleTop", "soleBase"), startIndex: 0 },
  { id: "demo-jess", displayName: "Jess", ability: "advanced", markerColor: "#34D399", path: loop("base1400", "cabanairaTop", "base1400"), startIndex: 0 },
  { id: "demo-tom", displayName: "Tom", ability: "beginner", markerColor: "#FBBF24", path: loop("limonettoBase", "morelTop", "limonettoBase"), startIndex: 0 },
  { id: "demo-priya", displayName: "Priya", ability: "expert", markerColor: "#F472B6", path: loop("pancaniBase", "pancaniTop", "base1400", "morelTop", "limonettoBase"), startIndex: 0 },
];
