import { graphIndex } from "@/lib/routing/graphInstance";
import { interpolateAlongLine } from "@/lib/geo/polyline";
import { bearingDegrees } from "@/lib/geo/haversine";
import { filterLocationSample } from "@/lib/geo/filters";
import { FRESHNESS_THRESHOLDS_SEC } from "@/lib/config/limits";
import { SIMULATED_SKIERS, type SimulatedSkierDef } from "@/lib/demo/simulatedSkiers";
import type { RegionId } from "@/lib/config/regions";
import type { Ability, FilteredLocationSample, MemberLocation, RawLocationSample } from "@/types";

/** A representative loop of graph nodes per region, used when "moving a friend to another resort". */
export const REGION_LOOPS: Record<RegionId, string[]> = {
  full: SIMULATED_SKIERS[3].path,
  "limone-sole": SIMULATED_SKIERS[0].path,
  "quota-1400": SIMULATED_SKIERS[1].path,
  limonetto: SIMULATED_SKIERS[2].path,
};

function edgeBetween(fromId: string, toId: string) {
  const edge = graphIndex.edgesFrom(fromId, { ability: "expert", excludeClosed: false }).find((e) => e.toNodeId === toId);
  if (!edge) throw new Error(`No graph edge from ${fromId} to ${toId} — check the simulated skier path.`);
  return edge;
}

interface RuntimeSkier {
  id: string;
  displayName: string;
  ability: Ability;
  markerColor: string;
  path: string[];
  pathIndex: number;
  edgeProgress: number;
  lastAccepted: FilteredLocationSample | null;
  presenceOverride: "stale" | "offline" | null;
  poorAccuracyUntilMs: number;
  pendingImpossibleJump: boolean;
  sharingEnabled: boolean;
  privacyRadiusMetres: number;
  source: "simulated" | "device";
}

export type SimulatorEvent =
  | { type: "location"; userId: string; location: MemberLocation }
  | { type: "rejected"; userId: string; reason: string };

type Listener = (event: SimulatorEvent) => void;

const SPEED_NOISE_FRACTION = 0.08;

export class DemoSimulator {
  private skiers = new Map<string, RuntimeSkier>();
  private listeners = new Set<Listener>();
  private running = true;
  private speedMultiplier = 1;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  constructor() {
    for (const def of SIMULATED_SKIERS) {
      this.addSkier(def);
    }
  }

  private addSkier(
    def: SimulatedSkierDef | (Omit<SimulatedSkierDef, "path"> & { path: string[] }),
    initialEdgeProgress = 0
  ) {
    this.skiers.set(def.id, {
      id: def.id,
      displayName: def.displayName,
      ability: def.ability,
      markerColor: def.markerColor,
      path: def.path,
      pathIndex: def.startIndex ?? 0,
      edgeProgress: initialEdgeProgress,
      lastAccepted: null,
      presenceOverride: null,
      poorAccuracyUntilMs: 0,
      pendingImpossibleJump: false,
      sharingEnabled: true,
      privacyRadiusMetres: 0,
      source: "simulated",
    });
  }

  /** Adds (or reconfigures) the real user's own entry so it flows through the identical pipeline. */
  addOrUpdateSelf(userId: string, displayName: string, ability: Ability, markerColor: string, startRegion: RegionId) {
    if (this.skiers.has(userId)) {
      const s = this.skiers.get(userId)!;
      s.displayName = displayName;
      s.ability = ability;
      s.markerColor = markerColor;
      return;
    }
    // Offset from the region's own scripted skier so "you" doesn't start
    // exactly co-located with them — makes friend-routing demos meaningful
    // from the first tick instead of a trivial ~0m route.
    this.addSkier(
      {
        id: userId,
        displayName,
        ability,
        markerColor,
        path: REGION_LOOPS[startRegion] ?? REGION_LOOPS["limone-sole"],
        startIndex: 0,
      },
      0.5
    );
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start() {
    this.running = true;
    if (this.intervalHandle) return;
    this.intervalHandle = setInterval(() => this.tick(2000), 2000);
  }

  pause() {
    this.running = false;
  }

  resume() {
    this.running = true;
  }

  stopLoop() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  setSpeedMultiplier(multiplier: number) {
    this.speedMultiplier = multiplier;
  }

  setSharing(userId: string, enabled: boolean) {
    const s = this.skiers.get(userId);
    if (s) s.sharingEnabled = enabled;
  }

  setPrivacyRadius(userId: string, radiusMetres: number) {
    const s = this.skiers.get(userId);
    if (s) s.privacyRadiusMetres = radiusMetres;
  }

  setPresenceOverride(userId: string, state: "stale" | "offline" | null) {
    const s = this.skiers.get(userId);
    if (s) s.presenceOverride = state;
  }

  triggerPoorAccuracy(userId: string, durationMs = 45_000) {
    const s = this.skiers.get(userId);
    if (s) s.poorAccuracyUntilMs = Date.now() + durationMs;
  }

  triggerImpossibleJump(userId: string) {
    const s = this.skiers.get(userId);
    if (s) s.pendingImpossibleJump = true;
  }

  moveSkierToRegion(userId: string, region: RegionId) {
    const s = this.skiers.get(userId);
    if (!s) return;
    s.path = REGION_LOOPS[region] ?? s.path;
    s.pathIndex = 0;
    s.edgeProgress = 0;
    s.lastAccepted = null; // deliberate teleport — not a GPS glitch, so don't feed it through jump rejection
  }

  setSelfSource(userId: string, source: "simulated" | "device") {
    const s = this.skiers.get(userId);
    if (s) s.source = source;
  }

  /** Feeds a real device geolocation reading through the identical filter pipeline used for simulated skiers. */
  ingestRawSample(userId: string, raw: RawLocationSample) {
    const s = this.skiers.get(userId);
    if (!s) return;
    this.processSample(s, raw);
  }

  currentLocation(userId: string): MemberLocation | null {
    const s = this.skiers.get(userId);
    if (!s?.lastAccepted) return null;
    return this.toMemberLocation(s);
  }

  allLocations(): MemberLocation[] {
    return [...this.skiers.values()]
      .filter((s) => s.lastAccepted && s.sharingEnabled)
      .map((s) => this.toMemberLocation(s));
  }

  private toMemberLocation(s: RuntimeSkier): MemberLocation {
    const accepted = s.lastAccepted!;
    let updatedAtMs = accepted.timestampMs;
    if (s.presenceOverride === "stale") {
      updatedAtMs = Date.now() - (FRESHNESS_THRESHOLDS_SEC.liveMaxAgeSec + 10) * 1000;
    } else if (s.presenceOverride === "offline") {
      updatedAtMs = Date.now() - (FRESHNESS_THRESHOLDS_SEC.staleMaxAgeSec + 30) * 1000;
    }
    return {
      userId: s.id,
      groupId: "demo-group",
      latitude: accepted.latitude,
      longitude: accepted.longitude,
      altitudeMetres: accepted.altitudeMetres ?? 0,
      altitudeSource: accepted.altitudeSource,
      speedKmh: accepted.speedMetresPerSecond != null ? accepted.speedMetresPerSecond * 3.6 : null,
      headingDegrees: accepted.headingDegrees,
      accuracyMetres: accepted.accuracyMetres,
      recordedAtMs: accepted.timestampMs,
      updatedAtMs,
      privacyRadiusMetres: s.privacyRadiusMetres,
    };
  }

  private tick(realDtMs: number) {
    if (!this.running) return;
    const now = Date.now();
    for (const s of this.skiers.values()) {
      if (s.source !== "simulated") continue;
      this.advance(s, realDtMs * this.speedMultiplier, now);
    }
  }

  private advance(s: RuntimeSkier, dtMs: number, nowMs: number) {
    const fromId = s.path[s.pathIndex];
    const toId = s.path[s.pathIndex + 1];

    if (toId == null) {
      // Reached the end of the path — loop back to the start. This is a
      // deliberate simulator reset, not a real movement, so we clear the
      // filter's "previous sample" rather than let it read as a GPS jump.
      s.pathIndex = 0;
      s.edgeProgress = 0;
      s.lastAccepted = null;
      return;
    }

    const edge = edgeBetween(fromId, toId);
    const durationMs = Math.max(1000, edge.durationSeconds * 1000);
    s.edgeProgress += dtMs / durationMs;

    if (s.edgeProgress >= 1) {
      s.edgeProgress = 0;
      s.pathIndex += 1;
      if (s.pathIndex >= s.path.length - 1) {
        s.pathIndex = s.path.length - 1;
      }
    }

    const [lon, lat] = interpolateAlongLine(edge.geometry, s.edgeProgress);
    const altitude = edge.startAltitudeMetres + (edge.endAltitudeMetres - edge.startAltitudeMetres) * s.edgeProgress;
    const nextPoint = interpolateAlongLine(edge.geometry, Math.min(1, s.edgeProgress + 0.02));
    const heading = bearingDegrees([lon, lat], nextPoint);
    const baseSpeedKmh = (edge.distanceMetres / 1000) / (edge.durationSeconds / 3600);
    const noise = 1 + (Math.random() * 2 - 1) * SPEED_NOISE_FRACTION;

    let raw: RawLocationSample = {
      latitude: lat,
      longitude: lon,
      accuracyMetres: nowMs < s.poorAccuracyUntilMs ? 70 + Math.random() * 25 : 6 + Math.random() * 8,
      altitudeMetres: altitude,
      altitudeAccuracyMetres: 8,
      speedMetresPerSecond: (baseSpeedKmh * noise) / 3.6,
      headingDegrees: heading,
      timestampMs: nowMs,
    };

    if (s.pendingImpossibleJump) {
      raw = { ...raw, latitude: lat + 0.4, longitude: lon + 0.4 };
      s.pendingImpossibleJump = false;
    }

    this.processSample(s, raw);
  }

  private processSample(s: RuntimeSkier, raw: RawLocationSample) {
    const outcome = filterLocationSample(raw, s.lastAccepted, Date.now());
    if (outcome.rejected) {
      this.emit({ type: "rejected", userId: s.id, reason: outcome.reason });
      return;
    }
    s.lastAccepted = outcome;
    this.emit({ type: "location", userId: s.id, location: this.toMemberLocation(s) });
  }

  private emit(event: SimulatorEvent) {
    for (const l of this.listeners) l(event);
  }
}

/** Module-level singleton — the demo experience is single-tab/in-memory by design (see DECISIONS.md). */
export const demoSimulator = new DemoSimulator();
