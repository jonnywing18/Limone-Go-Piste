import type { GraphEdge } from "@/lib/routing/types";
import type { EdgeFilterOptions, SkiGraphIndex } from "@/lib/routing/graph";
import type { RouteMode } from "@/types";

export type CostFn = (edge: GraphEdge) => number;

/** Cost functions per route mode. Kept small and independently testable. */
export const COST_FUNCTIONS: Record<RouteMode, CostFn> = {
  quickest: (edge) => edge.durationSeconds + (edge.waitSeconds ?? 0),
  easiest: (edge) => {
    const difficultyPenaltySeconds: Record<string, number> = {
      green: 0,
      blue: 60,
      red: 420,
      black: 1500,
      lift: 0,
      link: 0,
    };
    return edge.durationSeconds + (edge.waitSeconds ?? 0) + (difficultyPenaltySeconds[edge.difficulty] ?? 0);
  },
  "fewest-lifts": (edge) => {
    const liftPenaltySeconds = edge.type === "lift" ? 3600 : 0;
    return edge.durationSeconds + (edge.waitSeconds ?? 0) + liftPenaltySeconds;
  },
};

export interface PathResult {
  edges: GraphEdge[];
  totalCost: number;
}

/**
 * Dijkstra shortest path over the ski graph. The graph is small enough
 * (dozens of nodes) that Dijkstra's uniform-cost search is sufficient; the
 * CostFn seam is what makes route modes and ability filtering swappable and
 * unit-testable without needing an admissible heuristic for A*.
 */
export function findPath(
  graph: SkiGraphIndex,
  startNodeId: string,
  endNodeId: string,
  costFn: CostFn,
  filterOptions: EdgeFilterOptions
): PathResult | null {
  if (!graph.node(startNodeId) || !graph.node(endNodeId)) return null;
  if (startNodeId === endNodeId) return { edges: [], totalCost: 0 };

  const dist = new Map<string, number>([[startNodeId, 0]]);
  const prevEdge = new Map<string, GraphEdge>();
  const visited = new Set<string>();

  // Simple O(V^2) extraction is plenty for this graph size; a binary heap
  // would matter for a much larger network.
  while (true) {
    let currentId: string | null = null;
    let currentDist = Infinity;
    for (const [id, d] of dist) {
      if (!visited.has(id) && d < currentDist) {
        currentDist = d;
        currentId = id;
      }
    }
    if (currentId == null) break;
    if (currentId === endNodeId) break;
    visited.add(currentId);

    for (const edge of graph.edgesFrom(currentId, filterOptions)) {
      const candidate = currentDist + costFn(edge);
      const known = dist.get(edge.toNodeId);
      if (known == null || candidate < known) {
        dist.set(edge.toNodeId, candidate);
        prevEdge.set(edge.toNodeId, edge);
      }
    }
  }

  if (!dist.has(endNodeId)) return null;

  const edges: GraphEdge[] = [];
  let cursor = endNodeId;
  while (cursor !== startNodeId) {
    const edge = prevEdge.get(cursor);
    if (!edge) return null;
    edges.unshift(edge);
    cursor = edge.fromNodeId;
  }

  return { edges, totalCost: dist.get(endNodeId)! };
}
