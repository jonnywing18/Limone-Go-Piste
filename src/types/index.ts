import type { RegionId } from "@/lib/config/regions";

export type Ability = "beginner" | "intermediate" | "advanced" | "expert";

export type GroupRole = "host" | "participant" | "viewer";

export type PisteDifficulty = "green" | "blue" | "red" | "black";

export type EdgeStatus = "unknown" | "open" | "closed";

export type FreshnessState = "live" | "stale" | "offline";

/** A single raw geolocation reading, as delivered by the browser (or the simulator). */
export interface RawLocationSample {
  latitude: number;
  longitude: number;
  accuracyMetres: number;
  altitudeMetres: number | null;
  altitudeAccuracyMetres: number | null;
  speedMetresPerSecond: number | null;
  headingDegrees: number | null;
  timestampMs: number;
}

/** A sample that has passed the GPS filtering pipeline and is safe to display/store. */
export interface FilteredLocationSample extends RawLocationSample {
  /** True altitude is a required product field — this records where it came from. */
  altitudeSource: "device" | "estimated";
  /** Reduced-confidence readings are still shown, just flagged. */
  confidence: "normal" | "reduced";
  rejected?: false;
}

export interface RejectedLocationSample {
  rejected: true;
  reason:
    | "impossible-jump"
    | "stale-timestamp"
    | "poor-accuracy"
    | "speed-spike"
    | "duplicate";
  sample: RawLocationSample;
}

export interface MemberLocation {
  userId: string;
  groupId: string;
  latitude: number;
  longitude: number;
  altitudeMetres: number;
  altitudeSource: "device" | "estimated";
  speedKmh: number | null;
  headingDegrees: number | null;
  accuracyMetres: number;
  recordedAtMs: number;
  updatedAtMs: number;
  privacyRadiusMetres: number;
}

export interface GroupMemberSummary {
  userId: string;
  displayName: string;
  ability: Ability;
  role: GroupRole;
  markerColor: string;
  sharingEnabled: boolean;
  joinedAtMs: number;
  leftAtMs: number | null;
  privacyRadiusMetres: number;
}

export interface SkiGroupSummary {
  id: string;
  name: string;
  hostUserId: string;
  inviteCode: string;
  startsAtMs: number;
  expiresAtMs: number;
  endedAtMs: number | null;
  status: "active" | "expired" | "ended";
  regionScope: RegionId;
  meetingPoiId: string | null;
}

export type RouteMode = "quickest" | "easiest" | "fewest-lifts";

export interface RouteStep {
  edgeId: string;
  type: "piste" | "lift" | "link";
  name: string;
  region: RegionId;
  difficulty: PisteDifficulty | "lift" | "link";
  distanceMetres: number;
  durationSeconds: number;
  waitSeconds?: number;
  startAltitudeMetres: number;
  endAltitudeMetres: number;
  crossValley: boolean;
  status: EdgeStatus;
  confirmed: boolean;
  geometry: [number, number][];
}

export interface RouteResult {
  steps: RouteStep[];
  totalDistanceMetres: number;
  etaMinutesLow: number;
  etaMinutesHigh: number;
  liftCount: number;
  pisteCount: number;
  crossesValley: boolean;
  hardestDifficulty: PisteDifficulty | null;
  abilityWarning: boolean;
  /** Something on the route has no published open/closed status. */
  hasUnknownStatus: boolean;
  hasUnconfirmed: boolean;
  /** Set when the friend is on a lift: the route ends where they will get off. */
  destinationNote: string | null;
}

export interface RouteFailure {
  reason: "no-route" | "outside-graph" | "no-route-for-ability" | "closed";
  message: string;
}
