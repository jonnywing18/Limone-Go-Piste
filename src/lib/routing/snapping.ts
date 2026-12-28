import { haversineDistanceMetres, type LonLat } from "@/lib/geo/haversine";
import type { SkiGraphIndex } from "@/lib/routing/graph";
import type { GraphEdge, GraphNode } from "@/lib/routing/types";

export interface EdgeProjection {
  edge: GraphEdge;
  /** Metres from the point to the piste or lift line. */
  offsetMetres: number;
  /** 0 at the start of the edge, 1 at its end. */
  fraction: number;
  point: LonLat;
}

/** Closest position on a line, treating the few hundred metres involved as flat. */
export function projectOntoLine(line: LonLat[], [lon, lat]: LonLat): Omit<EdgeProjection, "edge"> {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = { offsetMetres: Infinity, along: 0, point: line[0] };
  let travelled = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const bx = (b[0] - a[0]) * k, by = b[1] - a[1];
    const px = (lon - a[0]) * k, py = lat - a[1];
    const lengthSquared = bx * bx + by * by;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / lengthSquared));
    const point: LonLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const segment = haversineDistanceMetres(a, b);
    const offsetMetres = haversineDistanceMetres(point, [lon, lat]);
    if (offsetMetres < best.offsetMetres) best = { offsetMetres, along: travelled + segment * t, point };
    travelled += segment;
  }
  return { offsetMetres: best.offsetMetres, fraction: travelled === 0 ? 0 : best.along / travelled, point: best.point };
}

/** Every piste, lift and link, nearest first. */
export function projectOntoEdges(graph: SkiGraphIndex, point: { lon: number; lat: number }): EdgeProjection[] {
  return graph.edges
    .map((edge) => ({ edge, ...projectOntoLine(edge.geometry, [point.lon, point.lat]) }))
    .sort((a, b) => a.offsetMetres - b.offsetMetres);
}

export function nearestNode(graph: SkiGraphIndex, point: { lon: number; lat: number }): { node: GraphNode; distanceMetres: number } {
  let best = { node: graph.nodes[0], distanceMetres: Infinity };
  for (const node of graph.nodes) {
    const distanceMetres = haversineDistanceMetres([point.lon, point.lat], [node.lon, node.lat]);
    if (distanceMetres < best.distanceMetres) best = { node, distanceMetres };
  }
  return best;
}
