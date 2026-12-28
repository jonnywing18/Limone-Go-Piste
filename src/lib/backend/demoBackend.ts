import { GROUP_LIMITS } from "@/lib/config/limits";
import { applyPrivacyRadius } from "@/lib/geo/privacy";
import { demoSimulator } from "@/lib/demo/simulator";
import { SIMULATED_SKIERS } from "@/lib/demo/simulatedSkiers";
import { readLocal } from "@/lib/storage/local";
import { PROFILE_STORAGE_KEY } from "@/lib/storage/keys";
import type {
  ActivitySummaryInput,
  ActivitySummaryRow,
  CreateGroupInput,
  FeedbackInput,
  GroupPreview,
  GroupState,
  GroupSubscriptionHandlers,
  JoinGroupInput,
  LocationUpdateInput,
  SkiBackend,
  TrackPointInput,
} from "@/lib/backend/types";
import type { RegionId } from "@/lib/config/regions";
import type { Ability, GroupMemberSummary, MemberLocation, SkiGroupSummary } from "@/types";

interface PersistedProfile {
  displayName: string;
  ability: Ability;
  defaultRegion: RegionId;
  markerColor: string;
}

function readPersistedProfile(): PersistedProfile | null {
  return readLocal<PersistedProfile>(PROFILE_STORAGE_KEY);
}

const DEMO_GROUP_ID = "demo-group";
const DEMO_INVITE_CODE = "SKIDEMO";
const DEMO_USER_ID_KEY = "get-piste:demo-user-id";

const SEEDED_LEADERBOARD: ActivitySummaryRow[] = [
  { id: "seed-sam", userId: "demo-sam", groupId: DEMO_GROUP_ID, displayName: "Sam", markerColor: "#38BDF8", startedAtMs: Date.now() - 5 * 3600_000, endedAtMs: null, distanceMetres: 18_400, verticalDescentMetres: 4_200, movingSeconds: 5_400, highestAltitudeMetres: 2_022, topSpeedKmh: 62, estimatedRuns: 6, estimatedLifts: 5 },
  { id: "seed-jess", userId: "demo-jess", groupId: DEMO_GROUP_ID, displayName: "Jess", markerColor: "#34D399", startedAtMs: Date.now() - 5 * 3600_000, endedAtMs: null, distanceMetres: 24_100, verticalDescentMetres: 6_100, movingSeconds: 6_600, highestAltitudeMetres: 2_022, topSpeedKmh: 71, estimatedRuns: 8, estimatedLifts: 7 },
  { id: "seed-tom", userId: "demo-tom", groupId: DEMO_GROUP_ID, displayName: "Tom", markerColor: "#FBBF24", startedAtMs: Date.now() - 5 * 3600_000, endedAtMs: null, distanceMetres: 9_800, verticalDescentMetres: 1_900, movingSeconds: 4_200, highestAltitudeMetres: 1_763, topSpeedKmh: 34, estimatedRuns: 4, estimatedLifts: 3 },
  { id: "seed-priya", userId: "demo-priya", groupId: DEMO_GROUP_ID, displayName: "Priya", markerColor: "#F472B6", startedAtMs: Date.now() - 5 * 3600_000, endedAtMs: null, distanceMetres: 31_200, verticalDescentMetres: 8_300, movingSeconds: 8_100, highestAltitudeMetres: 2_054, topSpeedKmh: 84, estimatedRuns: 10, estimatedLifts: 9 },
];

interface DemoState {
  group: SkiGroupSummary | null;
  members: Map<string, GroupMemberSummary>;
  leaderboard: ActivitySummaryRow[];
  feedback: FeedbackInput[];
}

// Module-level so the state survives across component remounts within a tab.
const state: DemoState = {
  group: null,
  members: new Map(),
  leaderboard: [...SEEDED_LEADERBOARD],
  feedback: [],
};

function ensureDemoUserId(): string {
  if (typeof window === "undefined") return "demo-you";
  let id = window.localStorage.getItem(DEMO_USER_ID_KEY);
  if (!id) {
    id = `demo-you-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEMO_USER_ID_KEY, id);
  }
  return id;
}

function seedMembersIfNeeded(selfUserId: string, selfSummary: GroupMemberSummary) {
  if (!state.members.has(selfUserId)) {
    state.members.set(selfUserId, selfSummary);
  }
  for (const def of SIMULATED_SKIERS) {
    if (!state.members.has(def.id)) {
      state.members.set(def.id, {
        userId: def.id,
        displayName: def.displayName,
        ability: def.ability,
        role: "participant",
        markerColor: def.markerColor,
        sharingEnabled: true,
        joinedAtMs: Date.now() - 5 * 3600_000,
        leftAtMs: null,
        privacyRadiusMetres: 0,
      });
    }
  }
}

function ensureGroup(regionScope: RegionId): SkiGroupSummary {
  if (!state.group) {
    const now = Date.now();
    state.group = {
      id: DEMO_GROUP_ID,
      name: "Demo group",
      hostUserId: ensureDemoUserId(),
      inviteCode: DEMO_INVITE_CODE,
      startsAtMs: now,
      expiresAtMs: now + GROUP_LIMITS.durationHours * 3600_000,
      endedAtMs: null,
      status: "active",
      regionScope,
      meetingPoiId: null,
    };
  }
  return state.group;
}

function locationsWithPrivacy(): MemberLocation[] {
  return demoSimulator.allLocations().map((loc) => {
    if (loc.privacyRadiusMetres <= 0) return loc;
    const fuzzed = applyPrivacyRadius(loc.userId, { lon: loc.longitude, lat: loc.latitude }, loc.privacyRadiusMetres);
    return { ...loc, longitude: fuzzed.lon, latitude: fuzzed.lat };
  });
}

/**
 * Demo Mode backend. Implements the same SkiBackend contract as the real server so
 * every screen and hook is backend-agnostic — this is entirely in-memory
 * plus the DemoSimulator, and never touches the network or IndexedDB
 * beyond a single localStorage key for a stable "you" identity.
 */
export class DemoBackend implements SkiBackend {
  readonly mode = "demo" as const;

  async ensureSession(): Promise<{ userId: string }> {
    return { userId: ensureDemoUserId() };
  }

  async createGroup(input: CreateGroupInput) {
    const userId = ensureDemoUserId();
    const group = ensureGroup(input.regionScope);
    seedMembersIfNeeded(userId, {
      userId,
      displayName: input.displayName,
      ability: input.ability,
      role: "host",
      markerColor: input.markerColor,
      sharingEnabled: true,
      joinedAtMs: Date.now(),
      leftAtMs: null,
      privacyRadiusMetres: 0,
    });
    demoSimulator.addOrUpdateSelf(userId, input.displayName, input.ability, input.markerColor, input.defaultRegion);
    demoSimulator.start();
    return { groupId: group.id, userId, inviteCode: group.inviteCode, expiresAtMs: group.expiresAtMs, regionScope: group.regionScope };
  }

  async getGroupPreview(_code: string): Promise<GroupPreview | null> {
    const group = ensureGroup("full");
    if (state.members.size === 0) {
      const persistedProfile = readPersistedProfile();
      seedMembersIfNeeded(ensureDemoUserId(), {
        userId: ensureDemoUserId(),
        displayName: persistedProfile?.displayName ?? "You",
        ability: persistedProfile?.ability ?? "intermediate",
        role: "host",
        markerColor: persistedProfile?.markerColor ?? "#ff7a29",
        sharingEnabled: true,
        joinedAtMs: Date.now(),
        leftAtMs: null,
        privacyRadiusMetres: 0,
      });
    }
    return {
      groupId: group.id,
      groupName: group.name,
      hostDisplayName: "Demo host",
      expiresAtMs: group.expiresAtMs,
      endedAtMs: group.endedAtMs,
      memberCount: Math.max(1, state.members.size),
      regionScope: group.regionScope,
    };
  }

  async joinGroupByCode(input: JoinGroupInput) {
    const userId = ensureDemoUserId();
    const group = ensureGroup(input.defaultRegion);
    seedMembersIfNeeded(userId, {
      userId,
      displayName: input.displayName,
      ability: input.ability,
      role: input.role ?? "participant",
      markerColor: input.markerColor,
      sharingEnabled: true,
      joinedAtMs: Date.now(),
      leftAtMs: null,
      privacyRadiusMetres: 0,
    });
    demoSimulator.addOrUpdateSelf(userId, input.displayName, input.ability, input.markerColor, input.defaultRegion);
    demoSimulator.start();
    return { groupId: group.id, userId, regionScope: group.regionScope };
  }

  async loadGroupState(_groupId: string): Promise<GroupState> {
    const userId = ensureDemoUserId();
    const group = ensureGroup("full");
    if (state.members.size === 0) {
      const persistedProfile = readPersistedProfile();
      seedMembersIfNeeded(userId, {
        userId,
        displayName: persistedProfile?.displayName ?? "You",
        ability: persistedProfile?.ability ?? "intermediate",
        role: "host",
        markerColor: persistedProfile?.markerColor ?? "#ff7a29",
        sharingEnabled: true,
        joinedAtMs: Date.now(),
        leftAtMs: null,
        privacyRadiusMetres: 0,
      });
    }
    return {
      group,
      members: [...state.members.values()].filter((m) => !m.leftAtMs),
      locations: locationsWithPrivacy(),
    };
  }

  subscribeToGroup(_groupId: string, handlers: GroupSubscriptionHandlers): () => void {
    handlers.onConnectionStateChanged("connected");
    const unsubscribe = demoSimulator.subscribe((event) => {
      if (event.type === "location") {
        handlers.onLocationsChanged(locationsWithPrivacy());
      }
    });
    // Membership/group changes in demo mode are driven by direct method calls
    // (setMeetingPoint, endGroup, etc.), which push their own snapshot below.
    return unsubscribe;
  }

  async upsertMyLocation(_groupId: string, location: LocationUpdateInput): Promise<void> {
    const userId = ensureDemoUserId();
    demoSimulator.ingestRawSample(userId, {
      latitude: location.latitude,
      longitude: location.longitude,
      accuracyMetres: location.accuracyMetres,
      altitudeMetres: location.altitudeMetres,
      altitudeAccuracyMetres: null,
      speedMetresPerSecond: location.speedKmh != null ? location.speedKmh / 3.6 : null,
      headingDegrees: location.headingDegrees,
      timestampMs: location.recordedAtMs,
    });
  }

  async insertTrackPoints(_groupId: string, _points: TrackPointInput[]): Promise<void> {
    // Demo Mode's own stats tracker (src/lib/stats) keeps track-point history
    // in IndexedDB directly; there is no server to also insert into.
  }

  async setSharingEnabled(_groupId: string, enabled: boolean): Promise<void> {
    const userId = ensureDemoUserId();
    demoSimulator.setSharing(userId, enabled);
    const member = state.members.get(userId);
    if (member) member.sharingEnabled = enabled;
  }

  async setPrivacyRadius(_groupId: string, metres: number): Promise<void> {
    const userId = ensureDemoUserId();
    demoSimulator.setPrivacyRadius(userId, metres);
    const member = state.members.get(userId);
    if (member) member.privacyRadiusMetres = metres;
  }

  async leaveGroup(_groupId: string): Promise<void> {
    const userId = ensureDemoUserId();
    const member = state.members.get(userId);
    if (member) member.leftAtMs = Date.now();
  }

  async endGroup(_groupId: string): Promise<void> {
    if (state.group) {
      state.group = { ...state.group, endedAtMs: Date.now(), status: "ended" };
    }
    demoSimulator.pause();
  }

  async removeMember(_groupId: string, userId: string): Promise<void> {
    const member = state.members.get(userId);
    if (member) member.leftAtMs = Date.now();
  }

  async setMeetingPoint(_groupId: string, poiId: string | null): Promise<void> {
    if (state.group) state.group = { ...state.group, meetingPoiId: poiId };
  }

  async submitActivitySummary(input: ActivitySummaryInput): Promise<void> {
    const userId = ensureDemoUserId();
    const member = state.members.get(userId);
    const existingIndex = state.leaderboard.findIndex((r) => r.userId === userId);
    const row: ActivitySummaryRow = {
      id: `demo-summary-${userId}`,
      userId,
      groupId: input.groupId,
      displayName: member?.displayName ?? "You",
      markerColor: member?.markerColor ?? "#ff7a29",
      startedAtMs: input.startedAtMs,
      endedAtMs: input.endedAtMs,
      distanceMetres: input.distanceMetres,
      verticalDescentMetres: input.verticalDescentMetres,
      movingSeconds: input.movingSeconds,
      highestAltitudeMetres: input.highestAltitudeMetres,
      topSpeedKmh: input.topSpeedKmh,
      estimatedRuns: input.estimatedRuns,
      estimatedLifts: input.estimatedLifts,
    };
    if (existingIndex >= 0) state.leaderboard[existingIndex] = row;
    else state.leaderboard.push(row);
  }

  async loadLeaderboard(_groupId: string): Promise<ActivitySummaryRow[]> {
    return [...state.leaderboard].sort((a, b) => b.verticalDescentMetres - a.verticalDescentMetres);
  }

  async submitFeedback(input: FeedbackInput): Promise<void> {
    state.feedback.push(input);
  }

  async logEvent(_eventName: string, _metadata: Record<string, unknown> = {}): Promise<void> {
    // No first-party analytics store in Demo Mode — nothing to send anywhere.
  }

  async deleteMyData(): Promise<void> {
    const userId = ensureDemoUserId();
    state.members.delete(userId);
    state.leaderboard = state.leaderboard.filter((r) => r.userId !== userId);
    if (typeof window !== "undefined") window.localStorage.removeItem(DEMO_USER_ID_KEY);
  }
}

export const demoBackend = new DemoBackend();
