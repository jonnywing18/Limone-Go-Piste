import type { Ability } from "@/types";
import type { GraphEdge, GraphNode, SkiGraph } from "@/lib/routing/types";

/** Difficulties an ability level is willing to ski, before any explicit override. */
export function allowedDifficulties(ability: Ability, acceptedHardWarning = false): string[] {
  switch (ability) {
    case "beginner":
      return acceptedHardWarning ? ["green", "blue", "red", "black"] : ["green", "blue"];
    case "intermediate":
      return acceptedHardWarning ? ["green", "blue", "red", "black"] : ["green", "blue", "red"];
    case "advanced":
    case "expert":
      return ["green", "blue", "red", "black"];
  }
}

export interface EdgeFilterOptions {
  ability: Ability;
  acceptedHardWarning?: boolean;
  /** Exclude edges verified closed. Unknown-status edges are always traversable (just labelled). */
  excludeClosed?: boolean;
}

export function edgeIsUsable(edge: GraphEdge, options: EdgeFilterOptions): boolean {
  if (options.excludeClosed !== false && edge.status === "closed") return false;
  if (edge.type !== "piste") return true;
  return allowedDifficulties(options.ability, options.acceptedHardWarning).includes(edge.difficulty);
}

export class SkiGraphIndex {
  readonly nodesById = new Map<string, GraphNode>();
  readonly outgoing = new Map<string, GraphEdge[]>();

  constructor(private graph: SkiGraph) {
    for (const node of graph.nodes) this.nodesById.set(node.id, node);
    for (const edge of graph.edges) {
      const list = this.outgoing.get(edge.fromNodeId) ?? [];
      list.push(edge);
      this.outgoing.set(edge.fromNodeId, list);
    }
  }

  /** Applies the resort's live status board. Anything it doesn't mention stays "unknown". */
  setStatuses(statuses: Record<string, "open" | "closed">): void {
    for (const edge of this.graph.edges) {
      const known = edge.statusRefs.map((ref) => statuses[ref]).filter(Boolean);
      edge.status = known.length === 0 ? "unknown" : known.includes("open") ? "open" : "closed";
    }
  }

  get nodes(): GraphNode[] {
    return this.graph.nodes;
  }

  get edges(): GraphEdge[] {
    return this.graph.edges;
  }

  node(id: string): GraphNode | undefined {
    return this.nodesById.get(id);
  }

  edgesFrom(nodeId: string, options: EdgeFilterOptions): GraphEdge[] {
    return (this.outgoing.get(nodeId) ?? []).filter((e) => edgeIsUsable(e, options));
  }
}
