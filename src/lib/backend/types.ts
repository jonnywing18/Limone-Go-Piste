import type { RegionId } from "@/lib/config/regions";
import type {
  Ability,
  GroupMemberSummary,
  GroupRole,
  MemberLocation,
  SkiGroupSummary,
} from "@/types";

export interface CreateGroupInput {
  displayName: string;
  ability: Ability;
  defaultRegion: RegionId;
  markerColor: string;
  groupName: string;
  regionScope: RegionId;
  durationHours?: number;
}

export interface JoinGroupInput {
  code: string;
  displayName: string;
  ability: Ability;
  defaultRegion: RegionId;
  markerColor: string;
  role?: GroupRole;
}

export interface GroupPreview {
  groupId: string;
  groupName: string;
  hostDisplayName: string;
  expiresAtMs: number;
  endedAtMs: number | null;
  memberCount: number;
  regionScope: RegionId;
}

export interface GroupState {
  group: SkiGroupSummary;
  members: GroupMemberSummary[];
  locations: MemberLocation[];
}

export interface ActivitySummaryInput {
  groupId: string;
  startedAtMs: number;
  endedAtMs: number | null;
  distanceMetres: number;
  verticalDescentMetres: number;
  movingSeconds: number;
  highestAltitudeMetres: number | null;
  topSpeedKmh: number | null;
  estimatedRuns: number;
  estimatedLifts: number;
}

export interface ActivitySummaryRow extends ActivitySummaryInput {
  id: string;
  userId: string;
  displayName: string;
  markerColor: string;
}

export interface FeedbackInput {
  groupId: string | null;
  rating: number;
  category: string;
  comment: string;
  contactEmail: string | null;
  appVersion: string;
  platform: string;
  screen: string;
}

export interface LocationUpdateInput {
  latitude: number;
  longitude: number;
  altitudeMetres: number;
  altitudeSource: "device" | "estimated";
  speedKmh: number | null;
  headingDegrees: number | null;
  accuracyMetres: number;
  recordedAtMs: number;
}

export interface TrackPointInput {
  latitude: number;
  longitude: number;
  altitudeMetres: number | null;
  speedKmh: number | null;
  accuracyMetres: number;
  recordedAtMs: number;
  clientPointId: string;
}

export interface GroupSubscriptionHandlers {
  onMembersChanged: (members: GroupMemberSummary[]) => void;
  onLocationsChanged: (locations: MemberLocation[]) => void;
  onGroupChanged: (group: SkiGroupSummary) => void;
  /** The group ended, or this person was removed. Nothing more should be sent. */
  onGroupGone: (message: string) => void;
  onConnectionStateChanged: (state: "connected" | "connecting" | "disconnected") => void;
}

export type BackendMode = "connected" | "demo";

/**
 * ServerBackend (real groups) and DemoBackend (simulated skiers) both
 * implement this, so screens never talk to either directly.
 */
export interface SkiBackend {
  readonly mode: BackendMode;
  ensureSession(): Promise<{ userId: string }>;
  createGroup(input: CreateGroupInput): Promise<{ groupId: string; userId: string; inviteCode: string; expiresAtMs: number; regionScope: RegionId }>;
  getGroupPreview(code: string): Promise<GroupPreview | null>;
  joinGroupByCode(input: JoinGroupInput): Promise<{ groupId: string; userId: string; regionScope: RegionId }>;
  loadGroupState(groupId: string): Promise<GroupState>;
  subscribeToGroup(groupId: string, handlers: GroupSubscriptionHandlers): () => void;
  upsertMyLocation(groupId: string, location: LocationUpdateInput): Promise<void>;
  insertTrackPoints(groupId: string, points: TrackPointInput[]): Promise<void>;
  setSharingEnabled(groupId: string, enabled: boolean): Promise<void>;
  setPrivacyRadius(groupId: string, metres: number): Promise<void>;
  leaveGroup(groupId: string): Promise<void>;
  endGroup(groupId: string): Promise<void>;
  removeMember(groupId: string, userId: string): Promise<void>;
  setMeetingPoint(groupId: string, poiId: string | null): Promise<void>;
  submitActivitySummary(input: ActivitySummaryInput): Promise<void>;
  loadLeaderboard(groupId: string): Promise<ActivitySummaryRow[]>;
  submitFeedback(input: FeedbackInput): Promise<void>;
  logEvent(eventName: string, metadata?: Record<string, unknown>): Promise<void>;
  deleteMyData(): Promise<void>;
}
