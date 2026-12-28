import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { GROUP_LIMITS, MARKER_COLORS } from "@/lib/config/limits";
import { isRegionId, type RegionId } from "@/lib/config/regions";
import type { ActivitySummaryRow, FeedbackInput, GroupPreview, GroupState, LocationUpdateInput } from "@/lib/backend/types";
import type { Ability, GroupMemberSummary, GroupRole, MemberLocation } from "@/types";

/**
 * The whole group server: one small in-memory store, no database.
 *
 * Every rule about who may see or change what lives here, so the browser is
 * never trusted with it. Only each person's latest position is held; history
 * stays on their own phone.
 *
 * Free hosts restart without warning. Each phone therefore holds a signed pass
 * describing its group and member, and presenting it rebuilds the group.
 */
export class GroupError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) { super(message); }
}

export interface ProfileInput { displayName: string; ability: Ability; markerColor: string; defaultRegion: RegionId }

interface Pass {
  v: 1; gid: string; gname: string; code: string; host: string; region: RegionId; start: number; exp: number;
  uid: string; name: string; ability: Ability; color: string; role: GroupRole; joined: number;
}
interface Member { summary: GroupMemberSummary; location: MemberLocation | null; summaryRow: ActivitySummaryRow | null }
interface Group {
  id: string; name: string; code: string; hostUserId: string; region: RegionId; startsAtMs: number; expiresAtMs: number;
  endedAtMs: number | null; meetingPoiId: string | null; members: Map<string, Member>; removed: Set<string>;
}

const ABILITIES: Ability[] = ["beginner", "intermediate", "advanced", "expert"];
const HOUR = 3600_000;
const finite = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);

export class GroupStore {
  private groups = new Map<string, Group>();
  private codes = new Map<string, string>();
  private endedIds = new Map<string, number>();
  private guesses = new Map<string, { count: number; resetAtMs: number }>();
  readonly feedback: (Omit<FeedbackInput, "contactEmail"> & { atMs: number })[] = [];

  constructor(private secret: string, private now: () => number = Date.now) {}

  // --- Joining ------------------------------------------------------------

  create(profile: unknown, groupName: unknown, region: unknown, durationHours: unknown) {
    this.sweep();
    if (this.groups.size >= GROUP_LIMITS.maxGroups) throw new GroupError("busy", "Too many groups are active. Try again later.", 503);
    const clean = this.cleanProfile(profile);
    const hours = finite(durationHours, 1, GROUP_LIMITS.maxDurationHours) ?? GROUP_LIMITS.durationHours;
    const now = this.now(), hostUserId = randomUUID();
    let code: string;
    do code = Array.from({ length: GROUP_LIMITS.inviteCodeLength }, () => GROUP_LIMITS.inviteCodeAlphabet[randomInt(GROUP_LIMITS.inviteCodeAlphabet.length)]).join("");
    while (this.codes.has(code));
    const group: Group = {
      id: randomUUID(), name: this.cleanText(groupName, 60) || "Limone ski group", code, hostUserId, region: isRegionId(region) ? region : "full",
      startsAtMs: now, expiresAtMs: now + hours * HOUR, endedAtMs: null, meetingPoiId: null, members: new Map(), removed: new Set(),
    };
    this.groups.set(group.id, group);
    this.codes.set(code, group.id);
    const member = this.addMember(group, hostUserId, clean, "host", true, now);
    return { token: this.sign(group, member), userId: hostUserId, groupId: group.id, inviteCode: code, expiresAtMs: group.expiresAtMs, regionScope: group.region };
  }

  preview(code: unknown, caller: string): GroupPreview | null {
    const group = this.byCode(code, caller);
    if (!group) return null;
    return {
      groupId: "", groupName: group.name, hostDisplayName: group.members.get(group.hostUserId)?.summary.displayName ?? "Your host",
      expiresAtMs: group.expiresAtMs, endedAtMs: group.endedAtMs, memberCount: group.members.size, regionScope: group.region,
    };
  }

  join(code: unknown, profile: unknown, role: unknown, caller: string, existingToken?: string | null) {
    const group = this.byCode(code, caller);
    if (!group) throw new GroupError("invite_not_found", "That code isn't active. Ask your host for a new one.", 404);
    const clean = this.cleanProfile(profile);
    // Opening the invite again on the same phone updates you instead of adding a second you.
    const pass = existingToken ? this.verify(existingToken) : null;
    const existing = pass?.gid === group.id && !group.removed.has(pass.uid) ? group.members.get(pass.uid) : undefined;
    if (existing) {
      Object.assign(existing.summary, { displayName: clean.displayName, ability: clean.ability, markerColor: clean.markerColor });
      return this.joined(group, existing);
    }
    // Two people the same colour is confusing on a map, so give the newcomer a free one.
    const taken = new Set([...group.members.values()].map((m) => m.summary.markerColor.toUpperCase()));
    if (taken.has(clean.markerColor.toUpperCase())) clean.markerColor = MARKER_COLORS.find((c) => !taken.has(c)) ?? clean.markerColor;
    if (group.members.size >= GROUP_LIMITS.maxMembers) throw new GroupError("group_full", "This group is full.", 409);
    const asViewer = role === "viewer";
    return this.joined(group, this.addMember(group, randomUUID(), clean, asViewer ? "viewer" : "participant", !asViewer, this.now()));
  }

  private joined(group: Group, member: Member) {
    return { token: this.sign(group, member), userId: member.summary.userId, groupId: group.id, regionScope: group.region };
  }

  // --- In a group -----------------------------------------------------------

  state(token: string, sharing?: boolean): GroupState & { userId: string; serverNowMs: number } {
    const { group, member } = this.enter(token, sharing);
    return {
      userId: member.summary.userId, serverNowMs: this.now(),
      group: {
        id: group.id, name: group.name, hostUserId: group.hostUserId, inviteCode: group.code, startsAtMs: group.startsAtMs, expiresAtMs: group.expiresAtMs,
        endedAtMs: group.endedAtMs, status: "active", regionScope: group.region, meetingPoiId: group.meetingPoiId,
      },
      members: [...group.members.values()].map((m) => ({ ...m.summary })),
      locations: [...group.members.values()].flatMap((m) => (m.location && m.summary.sharingEnabled ? [{ ...m.location }] : [])),
    };
  }

  /** Refused outright while sharing is off, whatever the phone sends. */
  updateLocation(token: string, input: Partial<LocationUpdateInput> & { ageMs?: number }, sharing?: boolean): void {
    const { group, member } = this.enter(token, sharing);
    if (!member.summary.sharingEnabled) throw new GroupError("sharing_off", "Location sharing is off.", 409);
    const latitude = finite(input.latitude, -90, 90), longitude = finite(input.longitude, -180, 180);
    if (latitude == null || longitude == null) throw new GroupError("bad_location", "That location wasn't valid.");
    const age = finite(input.ageMs, 0, 24 * HOUR);
    if (age == null || age > 10 * 60_000) throw new GroupError("too_old", "That position is too old to share.");
    const now = this.now(), recorded = now - age;
    if (member.location && recorded < member.location.recordedAtMs) return; // a late retry must not move them backwards
    member.location = {
      userId: member.summary.userId, groupId: group.id, latitude, longitude, altitudeMetres: finite(input.altitudeMetres, -100, 9000) ?? 0,
      altitudeSource: input.altitudeSource === "device" ? "device" : "estimated", speedKmh: finite(input.speedKmh, 0, 250), headingDegrees: finite(input.headingDegrees, 0, 360),
      accuracyMetres: finite(input.accuracyMetres, 0, 100_000) ?? 9999, recordedAtMs: recorded, updatedAtMs: recorded, privacyRadiusMetres: member.summary.privacyRadiusMetres,
    };
  }

  setSharing(token: string, enabled: unknown): void {
    const { member } = this.enter(token);
    member.summary.sharingEnabled = enabled === true;
    if (!member.summary.sharingEnabled) member.location = null;
    if (enabled === true && member.summary.role === "viewer") member.summary.role = "participant";
  }

  setPrivacy(token: string, metres: unknown): void {
    const { member } = this.enter(token);
    member.summary.privacyRadiusMetres = metres === 50 ? 50 : 0;
    member.location = null; // the next reading replaces it at the chosen precision
  }

  leave(token: string): void {
    const { group, member } = this.enter(token);
    this.drop(group, member.summary.userId);
  }

  remove(token: string, targetUserId: unknown): void {
    const group = this.asHost(token);
    if (typeof targetUserId !== "string" || targetUserId === group.hostUserId) throw new GroupError("bad_member", "That person can't be removed.");
    this.drop(group, targetUserId);
  }

  end(token: string): void {
    this.erase(this.asHost(token));
  }

  setMeetingPoint(token: string, poiId: unknown): void {
    const { group } = this.enter(token);
    group.meetingPoiId = typeof poiId === "string" && /^[a-z0-9-]{1,40}$/.test(poiId) ? poiId : null;
  }

  submitSummary(token: string, input: Record<string, unknown>): void {
    const { group, member } = this.enter(token);
    const n = (key: string, max: number) => finite(input[key], 0, max) ?? 0;
    member.summaryRow = {
      id: member.summary.userId, userId: member.summary.userId, groupId: group.id, displayName: member.summary.displayName, markerColor: member.summary.markerColor,
      startedAtMs: n("startedAtMs", 9e15), endedAtMs: this.now(), distanceMetres: n("distanceMetres", 500_000), verticalDescentMetres: n("verticalDescentMetres", 50_000), movingSeconds: n("movingSeconds", 86_400),
      highestAltitudeMetres: finite(input.highestAltitudeMetres, 0, 9000), topSpeedKmh: n("topSpeedKmh", 250), estimatedRuns: n("estimatedRuns", 200), estimatedLifts: n("estimatedLifts", 200),
    };
  }

  leaderboard(token: string): ActivitySummaryRow[] {
    const { group } = this.enter(token);
    return [...group.members.values()].flatMap((m) => (m.summaryRow ? [m.summaryRow] : [])).sort((a, b) => b.verticalDescentMetres - a.verticalDescentMetres);
  }

  submitFeedback(token: string, input: Record<string, unknown>): Omit<FeedbackInput, "contactEmail"> {
    this.enter(token);
    const entry = { groupId: null, rating: finite(input.rating, 1, 5) ?? 3, category: this.cleanText(input.category, 40), comment: this.cleanText(input.comment, 1000), appVersion: this.cleanText(input.appVersion, 40), platform: this.cleanText(input.platform, 200), screen: this.cleanText(input.screen, 40), atMs: this.now() };
    this.feedback.push(entry);
    if (this.feedback.length > 200) this.feedback.shift();
    return entry;
  }

  /** Expired groups are erased, positions included. */
  sweep(): void {
    const now = this.now();
    for (const group of this.groups.values()) if (group.expiresAtMs <= now) this.erase(group);
    for (const [id, until] of this.endedIds) if (until <= now) this.endedIds.delete(id);
    for (const [key, g] of this.guesses) if (g.resetAtMs <= now) this.guesses.delete(key);
  }

  // --- Internals --------------------------------------------------------------

  private enter(token: string, sharing?: boolean): { group: Group; member: Member } {
    this.sweep();
    const pass = this.verify(token);
    if (!pass) throw new GroupError("bad_pass", "Your group pass isn't valid. Join again with the code.", 401);
    if (pass.exp <= this.now() || this.endedIds.has(pass.gid)) throw new GroupError("group_ended", "This group has ended.", 410);
    let group = this.groups.get(pass.gid);
    if (!group) {
      group = { id: pass.gid, name: pass.gname, code: pass.code, hostUserId: pass.host, region: pass.region, startsAtMs: pass.start, expiresAtMs: pass.exp, endedAtMs: null, meetingPoiId: null, members: new Map(), removed: new Set() };
      this.groups.set(group.id, group);
      this.codes.set(group.code, group.id);
    }
    if (group.removed.has(pass.uid)) throw new GroupError("removed", "You're no longer in this group.", 403);
    let member = group.members.get(pass.uid);
    // After a restart the phone tells us whether sharing was on; silence means off.
    if (!member) member = this.addMember(group, pass.uid, { displayName: pass.name, ability: pass.ability, markerColor: pass.color, defaultRegion: pass.region }, pass.role, sharing === true, pass.joined);
    return { group, member };
  }

  private asHost(token: string): Group {
    const { group, member } = this.enter(token);
    if (member.summary.userId !== group.hostUserId) throw new GroupError("not_host", "Only the host can do that.", 403);
    return group;
  }

  private addMember(group: Group, userId: string, p: ProfileInput, role: GroupRole, sharing: boolean, joinedAtMs: number): Member {
    const member: Member = { summary: { userId, displayName: p.displayName, ability: p.ability, role, markerColor: p.markerColor, sharingEnabled: sharing, joinedAtMs, leftAtMs: null, privacyRadiusMetres: 0 }, location: null, summaryRow: null };
    group.members.set(userId, member);
    return member;
  }

  private drop(group: Group, userId: string): void {
    group.members.delete(userId);
    group.removed.add(userId);
  }

  private erase(group: Group): void {
    this.endedIds.set(group.id, group.expiresAtMs);
    this.groups.delete(group.id);
    this.codes.delete(group.code);
  }

  private byCode(code: unknown, caller: string): Group | null {
    this.sweep();
    const now = this.now(), seen = this.guesses.get(caller);
    if (seen && seen.count >= GROUP_LIMITS.maxInviteMissesPerWindow) throw new GroupError("slow_down", "Too many wrong codes. Wait ten minutes and try again.", 429);
    const group = typeof code === "string" ? this.groups.get(this.codes.get(code.trim().toUpperCase()) ?? "") : undefined;
    if (group) return group;
    this.guesses.set(caller, { count: (seen?.count ?? 0) + 1, resetAtMs: seen?.resetAtMs ?? now + 10 * 60_000 });
    return null;
  }

  private cleanText(value: unknown, max: number): string {
    return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
  }

  private cleanProfile(value: unknown): ProfileInput {
    const p = (value ?? {}) as Record<string, unknown>;
    const displayName = this.cleanText(p.displayName, 24);
    if (!displayName) throw new GroupError("name_needed", "Enter a name your friends will recognise.");
    return {
      displayName, ability: ABILITIES.includes(p.ability as Ability) ? (p.ability as Ability) : "intermediate",
      markerColor: typeof p.markerColor === "string" && /^#[0-9a-f]{6}$/i.test(p.markerColor) ? p.markerColor : "#FF7A29",
      defaultRegion: isRegionId(p.defaultRegion) ? p.defaultRegion : "full",
    };
  }

  private mac(body: string): Buffer {
    return createHmac("sha256", this.secret).update(body).digest();
  }

  private sign(group: Group, member: Member): string {
    const s = member.summary;
    const pass: Pass = { v: 1, gid: group.id, gname: group.name, code: group.code, host: group.hostUserId, region: group.region, start: group.startsAtMs, exp: group.expiresAtMs, uid: s.userId, name: s.displayName, ability: s.ability, color: s.markerColor, role: s.role, joined: s.joinedAtMs };
    const body = Buffer.from(JSON.stringify(pass)).toString("base64url");
    return `${body}.${this.mac(body).toString("base64url")}`;
  }

  private verify(token: string): Pass | null {
    const [body, signature, extra] = (token ?? "").split(".");
    if (!body || !signature || extra !== undefined) return null;
    const given = Buffer.from(signature, "base64url"), expected = this.mac(body);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    try {
      const pass = JSON.parse(Buffer.from(body, "base64url").toString()) as Pass;
      return pass.v === 1 ? pass : null;
    } catch { return null; }
  }
}

// One store per process, surviving hot reloads and shared between route bundles.
const holder = globalThis as typeof globalThis & { __gopisteStore?: GroupStore };
export function groupStore(): GroupStore {
  if (!holder.__gopisteStore) {
    const secret = process.env.GROUP_SECRET;
    if (!secret) console.warn("GROUP_SECRET is not set: groups will be lost if the server restarts.");
    holder.__gopisteStore = new GroupStore(secret || randomBytes(32).toString("hex"));
  }
  return holder.__gopisteStore;
}
