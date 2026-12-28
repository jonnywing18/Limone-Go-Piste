import { haversineDistanceMetres, type LonLat } from "@/lib/geo/haversine";
import { ROUTE_LIMITS } from "@/lib/config/limits";
import { COST_FUNCTIONS, findPath } from "@/lib/routing/astar";
import { SkiGraphIndex, type EdgeFilterOptions } from "@/lib/routing/graph";
import { etaRangeMinutes } from "@/lib/routing/eta";
import { nearestNode, projectOntoEdges, type EdgeProjection } from "@/lib/routing/snapping";
import type { GraphEdge, GraphNode } from "@/lib/routing/types";
import type { Ability, PisteDifficulty, RouteFailure, RouteMode, RouteResult, RouteStep } from "@/types";

export interface RouteRequest {
  from: { lon: number; lat: number };
  to: { lon: number; lat: number };
  ability: Ability;
  mode: RouteMode;
  /** User has explicitly accepted a route harder than their stated ability. */
  acceptedHardWarning?: boolean;
}

const START = "__start", END = "__end";
const DIFFICULTY_RANK: Record<PisteDifficulty, number> = { green: 0, blue: 1, red: 2, black: 3 };
/** A phone's GPS is good to about 10–20 m on open slopes, so nearby parallel pistes are all candidates. */
const ON_PISTE_METRES = 45;
const ON_LIFT_METRES = 20;
/** Beyond this from anything mapped we say so instead of inventing a route. */
const MAX_WALK_METRES = 1200;
const WALK_SPEED = 0.9;

function lineLength(line: LonLat[]): number {
  return line.slice(1).reduce((sum, p, i) => sum + haversineDistanceMetres(line[i], p), 0);
}

/** The part of an edge between two fractions of its length. */
function cut(edge: GraphEdge, from: number, to: number, id: string, fromNodeId: string, toNodeId: string): GraphEdge {
  const total = lineLength(edge.geometry) || 1;
  const at = (fraction: number): LonLat => {
    let left = fraction * total;
    for (let i = 1; i < edge.geometry.length; i++) {
      const [a, b] = [edge.geometry[i - 1], edge.geometry[i]];
      const segment = haversineDistanceMetres(a, b);
      if (left <= segment || i === edge.geometry.length - 1) {
        const t = segment === 0 ? 0 : Math.min(1, left / segment);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
      left -= segment;
    }
    return edge.geometry[edge.geometry.length - 1];
  };
  const middle: LonLat[] = [];
  let travelled = 0;
  for (let i = 1; i < edge.geometry.length - 1; i++) {
    travelled += haversineDistanceMetres(edge.geometry[i - 1], edge.geometry[i]);
    const f = travelled / total;
    if (f > from + 0.001 && f < to - 0.001) middle.push(edge.geometry[i]);
  }
  const share = Math.max(0, to - from);
  const altitude = (f: number) => Math.round(edge.startAltitudeMetres + (edge.endAltitudeMetres - edge.startAltitudeMetres) * f);
  return {
    ...edge, id, fromNodeId, toNodeId,
    distanceMetres: Math.round(edge.distanceMetres * share),
    durationSeconds: Math.round(edge.durationSeconds * share),
    // Already on the lift: no queue left to wait in.
    waitSeconds: from > 0 ? 0 : edge.waitSeconds,
    startAltitudeMetres: altitude(from), endAltitudeMetres: altitude(to),
    geometry: [at(from), ...middle, at(to)],
  };
}

function walk(id: string, name: string, from: LonLat, to: LonLat, fromNodeId: string, toNodeId: string, altitude: number, region: GraphEdge["region"]): GraphEdge {
  const metres = haversineDistanceMetres(from, to);
  return {
    id, type: "link", name, fromNodeId, toNodeId, distanceMetres: Math.round(metres), durationSeconds: Math.round(metres / WALK_SPEED),
    startAltitudeMetres: altitude, endAltitudeMetres: altitude, difficulty: "link", region, crossValley: false, status: "unknown", statusRefs: [], confirmed: true, geometry: [from, to],
  };
}

/** Which pistes (or which one lift) a GPS position most plausibly belongs to. */
function candidates(all: EdgeProjection[]): { onLift: EdgeProjection | null; pistes: EdgeProjection[] } {
  const slopes = all.filter((p) => p.edge.type === "piste");
  const lift = all.find((p) => p.edge.type === "lift" && p.edge.id !== "lift-L2-down" && p.fraction > 0.04 && p.fraction < 0.97);
  const nearestSlope = slopes[0]?.offsetMetres ?? Infinity;
  const onLift = lift && lift.offsetMetres <= ON_LIFT_METRES && nearestSlope > lift.offsetMetres + 15 ? lift : null;
  return { onLift, pistes: slopes.filter((p) => p.offsetMetres <= ON_PISTE_METRES) };
}

function overlay(graph: SkiGraphIndex, request: RouteRequest): { index: SkiGraphIndex; note: string | null } | null {
  const fromPoint: LonLat = [request.from.lon, request.from.lat], toPoint: LonLat = [request.to.lon, request.to.lat];
  const start = candidates(projectOntoEdges(graph, request.from)), end = candidates(projectOntoEdges(graph, request.to));
  const startNode = nearestNode(graph, request.from), endNode = nearestNode(graph, request.to);
  if (!start.onLift && !start.pistes.length && startNode.distanceMetres > MAX_WALK_METRES) return null;
  if (!end.onLift && !end.pistes.length && endNode.distanceMetres > MAX_WALK_METRES) return null;

  const extra: GraphEdge[] = [];
  let note: string | null = null;
  const offsetPenalty = (e: GraphEdge, metres: number): GraphEdge => ({ ...e, durationSeconds: e.durationSeconds + Math.round(metres / WALK_SPEED) });

  if (start.onLift) {
    extra.push(cut(start.onLift.edge, start.onLift.fraction, 1, "from-lift", START, start.onLift.edge.toNodeId));
  } else {
    start.pistes.forEach((p, i) => extra.push(offsetPenalty(cut(p.edge, p.fraction, 1, `from-${i}`, START, p.edge.toNodeId), p.offsetMetres)));
    // Standing at a station or junction, or off the mapped pistes: walk to the nearest one.
    const reachable = graph.nodes.filter((n) => haversineDistanceMetres(fromPoint, [n.lon, n.lat]) <= ON_PISTE_METRES);
    const targets = reachable.length ? reachable : start.pistes.length ? [] : [startNode.node];
    targets.forEach((n) => extra.push(walk(`from-${n.id}`, "Make your way to the piste or lift", fromPoint, [n.lon, n.lat], START, n.id, n.altitude, n.region)));
  }

  if (end.onLift) {
    // You can't board half way up, so meet them where they get off.
    const top = graph.node(end.onLift.edge.toNodeId)!;
    note = `They look to be on ${end.onLift.edge.name}. This takes you to where they get off.`;
    extra.push({ ...walk("to-lift", "Meet at the top of the lift", [top.lon, top.lat], [top.lon, top.lat], top.id, END, top.altitude, top.region) });
  } else {
    end.pistes.forEach((p, i) => extra.push(offsetPenalty(cut(p.edge, 0, p.fraction, `to-${i}`, p.edge.fromNodeId, END), p.offsetMetres)));
    const reachable = graph.nodes.filter((n) => haversineDistanceMetres(toPoint, [n.lon, n.lat]) <= ON_PISTE_METRES);
    const targets = reachable.length ? reachable : end.pistes.length ? [] : [endNode.node];
    targets.forEach((n) => extra.push(walk(`to-${n.id}`, "Last few steps", [n.lon, n.lat], toPoint, n.id, END, n.altitude, n.region)));
    // Friend is further down the very piste you're on.
    for (const s of start.onLift ? [] : start.pistes) {
      const same = end.pistes.find((p) => p.edge.id === s.edge.id && p.fraction >= s.fraction);
      if (same) extra.push(offsetPenalty(cut(s.edge, s.fraction, same.fraction, `direct-${s.edge.id}`, START, END), s.offsetMetres + same.offsetMetres));
    }
  }

  const virtual = (id: string, [lon, lat]: LonLat, near: GraphNode): GraphNode => ({ ...near, id, lon, lat, label: id });
  return {
    index: new SkiGraphIndex({ nodes: [...graph.nodes, virtual(START, fromPoint, startNode.node), virtual(END, toPoint, endNode.node)], edges: [...graph.edges, ...extra] }),
    note,
  };
}

/** Consecutive pieces of the same piste read as one step. */
function mergeSteps(edges: GraphEdge[]): RouteStep[] {
  const steps: RouteStep[] = [];
  for (const edge of edges) {
    if (edge.type !== "lift" && edge.distanceMetres < 15) continue; // too short to be worth a line
    const last = steps[steps.length - 1];
    if (last && last.type === edge.type && last.name === edge.name && last.difficulty === edge.difficulty) {
      last.distanceMetres += edge.distanceMetres;
      last.durationSeconds += edge.durationSeconds;
      last.endAltitudeMetres = edge.endAltitudeMetres;
      last.geometry = [...last.geometry, ...edge.geometry.slice(1)];
      last.confirmed &&= edge.confirmed;
      if (edge.status !== "open") last.status = edge.status;
      continue;
    }
    steps.push({
      edgeId: edge.id, type: edge.type, name: edge.name, region: edge.region, difficulty: edge.difficulty,
      distanceMetres: edge.distanceMetres, durationSeconds: edge.durationSeconds, waitSeconds: edge.waitSeconds,
      startAltitudeMetres: edge.startAltitudeMetres, endAltitudeMetres: edge.endAltitudeMetres,
      crossValley: edge.crossValley, status: edge.status, confirmed: edge.confirmed, geometry: [...edge.geometry],
    });
  }
  return steps;
}

function summarise(edges: GraphEdge[], destinationNote: string | null, abilityWarning: boolean): RouteResult {
  const steps = mergeSteps(edges);
  const { low, high } = etaRangeMinutes(edges.reduce((s, e) => s + e.durationSeconds + (e.waitSeconds ?? 0), 0));
  const pistes = steps.filter((s) => s.type === "piste").map((s) => s.difficulty as PisteDifficulty);
  return {
    steps,
    totalDistanceMetres: edges.reduce((s, e) => s + e.distanceMetres, 0),
    etaMinutesLow: low, etaMinutesHigh: high,
    liftCount: steps.filter((s) => s.type === "lift").length,
    pisteCount: pistes.length,
    crossesValley: new Set(steps.map((s) => s.region)).size > 1,
    hardestDifficulty: pistes.length ? pistes.reduce((a, b) => (DIFFICULTY_RANK[b] > DIFFICULTY_RANK[a] ? b : a)) : null,
    abilityWarning,
    hasUnknownStatus: steps.some((s) => s.type !== "link" && s.status === "unknown"),
    hasUnconfirmed: steps.some((s) => !s.confirmed),
    destinationNote,
  };
}

export function calculateRoute(
  graph: SkiGraphIndex,
  request: RouteRequest
): { ok: true; route: RouteResult } | { ok: false; failure: RouteFailure } {
  const built = overlay(graph, request);
  if (!built) {
    return { ok: false, failure: { reason: "outside-graph", message: "You or they are too far from Limone's pistes and lifts to work out a route." } };
  }
  const { index, note } = built;
  const costFn = COST_FUNCTIONS[request.mode];
  const search = (options: EdgeFilterOptions) => findPath(index, START, END, costFn, options);

  const within = search({ ability: request.ability });
  if (within) return { ok: true, route: summarise(within.edges, note, false) };

  // Nothing within their ability. Never upgrade silently: the screen asks first.
  const harder = search({ ability: "expert" });
  if (harder) return { ok: true, route: summarise(harder.edges, note, !request.acceptedHardWarning) };

  const ignoringClosures = search({ ability: "expert", excludeClosed: false });
  if (ignoringClosures) {
    const closed = [...new Set(ignoringClosures.edges.filter((e) => e.status === "closed").map((e) => e.name))];
    return { ok: false, failure: { reason: "closed", message: `No open route right now. The way there needs ${closed.join(", ")}, listed as closed.` } };
  }
  return { ok: false, failure: { reason: "no-route", message: "No route could be found between these points." } };
}

/** Whether a friend has moved enough to be worth rerouting, rather than on every location tick. */
export function shouldRecalculateRoute(
  lastCalculatedFor: { lon: number; lat: number },
  currentPosition: { lon: number; lat: number },
  lastCalculatedAtMs: number,
  nowMs: number = Date.now()
): boolean {
  if (nowMs - lastCalculatedAtMs < ROUTE_LIMITS.minRecalculationIntervalMs) return false;
  return haversineDistanceMetres([lastCalculatedFor.lon, lastCalculatedFor.lat], [currentPosition.lon, currentPosition.lat]) >= ROUTE_LIMITS.minRecalculationDistanceMetres;
}

export type RouteLevel = "easy" | "medium" | "hard";
export const ROUTE_LEVELS: RouteLevel[] = ["easy", "medium", "hard"];
/** Easy = blue pistes only, Medium = up to red, Hard = up to black. */
const LEVEL_ABILITY: Record<RouteLevel, Ability> = { easy: "beginner", medium: "intermediate", hard: "expert" };

export interface RouteOptions {
  /** The quickest open route at each level, or null when there isn't one. */
  options: Record<RouteLevel, RouteResult | null>;
  /** Set when a level's quickest route is the very same as an easier level's. */
  sameAs: Partial<Record<RouteLevel, RouteLevel>>;
}

export function levelForAbility(ability: Ability): RouteLevel {
  return ability === "beginner" ? "easy" : ability === "intermediate" ? "medium" : "hard";
}

export function calculateRouteOptions(
  graph: SkiGraphIndex,
  request: Pick<RouteRequest, "from" | "to">
): ({ ok: true } & RouteOptions) | { ok: false; failure: RouteFailure } {
  const built = overlay(graph, { ...request, ability: "expert", mode: "quickest" });
  if (!built) {
    return { ok: false, failure: { reason: "outside-graph", message: "You or they are too far from Limone's pistes and lifts to work out a route." } };
  }
  const { index, note } = built;
  const search = (options: EdgeFilterOptions) => findPath(index, START, END, COST_FUNCTIONS.quickest, options);

  const options = { easy: null, medium: null, hard: null } as RouteOptions["options"];
  const sameAs: RouteOptions["sameAs"] = {};
  const seen = new Map<string, RouteLevel>();
  for (const level of ROUTE_LEVELS) {
    const found = search({ ability: LEVEL_ABILITY[level] });
    if (!found) continue;
    options[level] = summarise(found.edges, note, false);
    const key = found.edges.map((e) => e.id).join(">");
    if (seen.has(key)) sameAs[level] = seen.get(key);
    else seen.set(key, level);
  }
  if (options.hard) return { ok: true, options, sameAs };

  const ignoringClosures = search({ ability: "expert", excludeClosed: false });
  if (ignoringClosures) {
    const closed = [...new Set(ignoringClosures.edges.filter((e) => e.status === "closed").map((e) => e.name))];
    return { ok: false, failure: { reason: "closed", message: `No open route right now. The way there needs ${closed.join(", ")}, listed as closed.` } };
  }
  return { ok: false, failure: { reason: "no-route", message: "No route could be found between these points." } };
}
