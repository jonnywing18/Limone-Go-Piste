import { clearLocal, readLocal, writeLocal } from "@/lib/storage/local";
import type {
  ActivitySummaryInput, ActivitySummaryRow, CreateGroupInput, FeedbackInput, GroupPreview, GroupState, GroupSubscriptionHandlers,
  JoinGroupInput, LocationUpdateInput, SkiBackend, TrackPointInput,
} from "@/lib/backend/types";

const PASS_KEY = "gopiste:pass", SHARING_KEY = "gopiste:sharing", PRIVACY_KEY = "gopiste:privacy-radius";
const POLL_MS = 5_000, RETRY_MS = 8_000;

interface StoredPass { token: string; userId: string; groupId: string }

export class ServerError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) { super(message); }
  /** This phone has no place in the group any more. */
  get isFinal() { return this.status === 401 || this.status === 403 || this.status === 410; }
}

/** Whether this phone may send positions. Read before every single send. */
export function sharingWanted(): boolean {
  return readLocal<boolean>(SHARING_KEY) !== false;
}

/** The blur is applied on this phone, so this phone's copy of the setting is the one that counts. */
export function privacyRadiusWanted(): number {
  return readLocal<number>(PRIVACY_KEY) === 50 ? 50 : 0;
}

export class ServerBackend implements SkiBackend {
  readonly mode = "connected" as const;
  private sending = false;
  private waiting: { location: LocationUpdateInput; groupId: string } | null = null;

  private pass(): StoredPass | null { return readLocal<StoredPass>(PASS_KEY); }

  private async call<T>(action: string, body: unknown = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`/api/group/${action}`, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(action === "create" || action === "join" || action === "preview" ? 75_000 : 15_000),
        headers: { "Content-Type": "application/json", "x-group-pass": this.pass()?.token ?? "", "x-sharing": sharingWanted() ? "1" : "0" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new ServerError("offline", "Can't reach GoPiste. Check your signal and try again.", 0);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ServerError(data.error ?? "server_error", data.message ?? "Something went wrong. Try again.", response.status);
    return data as T;
  }

  async ensureSession() { return { userId: this.pass()?.userId ?? "" }; }

  async createGroup(input: CreateGroupInput) {
    const r = await this.call<StoredPass & { inviteCode: string; expiresAtMs: number; regionScope: CreateGroupInput["regionScope"] }>("create", { profile: input, groupName: input.groupName, region: input.regionScope, durationHours: input.durationHours });
    writeLocal(SHARING_KEY, true);
    writeLocal(PRIVACY_KEY, 0);
    writeLocal(PASS_KEY, { token: r.token, userId: r.userId, groupId: r.groupId });
    return r;
  }

  async getGroupPreview(code: string) { return (await this.call<{ preview: GroupPreview | null }>("preview", { code })).preview; }

  async joinGroupByCode(input: JoinGroupInput) {
    const r = await this.call<StoredPass & { regionScope: JoinGroupInput["defaultRegion"] }>("join", { code: input.code, profile: input, role: input.role });
    writeLocal(SHARING_KEY, input.role !== "viewer");
    writeLocal(PRIVACY_KEY, 0);
    writeLocal(PASS_KEY, { token: r.token, userId: r.userId, groupId: r.groupId });
    return r;
  }

  async loadGroupState(): Promise<GroupState> {
    const askedAt = Date.now();
    const state = await this.call<GroupState & { userId: string; serverNowMs: number }>("state");
    // Show ages by this phone's own clock, so a wrong clock never makes a friend look stale.
    const skew = (askedAt + Date.now()) / 2 - state.serverNowMs;
    const shift = (ms: number) => Math.round(ms + skew);
    // A "stop" tapped without signal may never have arrived. Keep insisting until the server agrees.
    const me = state.members.find((m) => m.userId === state.userId);
    if (me?.sharingEnabled && !sharingWanted()) {
      await this.call("sharing", { enabled: false });
      me.sharingEnabled = false;
      state.locations = state.locations.filter((l) => l.userId !== state.userId);
    }
    if (me && me.privacyRadiusMetres !== privacyRadiusWanted()) {
      me.privacyRadiusMetres = privacyRadiusWanted();
      await this.call("privacy", { metres: me.privacyRadiusMetres });
    }
    return {
      group: { ...state.group, startsAtMs: shift(state.group.startsAtMs), expiresAtMs: shift(state.group.expiresAtMs) },
      members: state.members,
      locations: state.locations.map((l) => ({ ...l, recordedAtMs: shift(l.recordedAtMs), updatedAtMs: shift(l.updatedAtMs) })),
    };
  }

  subscribeToGroup(_groupId: string, handlers: GroupSubscriptionHandlers): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null, stopped = false, busy = false;
    const next = (ms: number) => { if (timer) clearTimeout(timer); if (!stopped) timer = setTimeout(tick, ms); };
    const tick = async () => {
      if (stopped || busy) return;
      if (document.visibilityState === "hidden") return next(POLL_MS);
      busy = true;
      try {
        const state = await this.loadGroupState();
        if (stopped) return;
        handlers.onGroupChanged(state.group);
        handlers.onMembersChanged(state.members);
        handlers.onLocationsChanged(state.locations);
        handlers.onConnectionStateChanged("connected");
        next(POLL_MS);
      } catch (error) {
        if (stopped) return;
        if (error instanceof ServerError && error.isFinal) { stopped = true; handlers.onGroupGone(error.message); return; }
        handlers.onConnectionStateChanged("disconnected");
        next(RETRY_MS);
      } finally { busy = false; }
    };
    const wake = () => { if (document.visibilityState === "visible") next(0); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    next(0);
    return () => { stopped = true; if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }

  /** Sends one position at a time. On a bad signal only the newest is kept, so old ones never pile up. */
  async upsertMyLocation(groupId: string, location: LocationUpdateInput): Promise<void> {
    if (!sharingWanted()) { this.waiting = null; return; }
    this.waiting = { location, groupId };
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.waiting && sharingWanted() && this.pass()?.groupId === this.waiting.groupId) {
        const { location: current } = this.waiting;
        this.waiting = null;
        await this.call("location", { ...current, ageMs: Math.max(0, Date.now() - current.recordedAtMs) });
      }
    } catch { /* the next GPS reading tries again */ } finally { this.sending = false; }
  }

  async insertTrackPoints(_groupId: string, _points: TrackPointInput[]): Promise<void> { /* History stays on the phone. */ }

  async setSharingEnabled(_groupId: string, enabled: boolean): Promise<void> {
    // Local switch first: nothing leaves the phone from this moment, signal or not.
    writeLocal(SHARING_KEY, enabled);
    if (!enabled) this.waiting = null;
    try { await this.call("sharing", { enabled }); } catch (error) { if (enabled || (error instanceof ServerError && error.isFinal)) throw error; }
  }

  async setPrivacyRadius(_groupId: string, metres: number) {
    writeLocal(PRIVACY_KEY, metres);
    this.waiting = null;
    await this.call("privacy", { metres });
  }
  async leaveGroup() { try { await this.call("leave"); } catch (e) { if (!(e instanceof ServerError && e.isFinal)) throw e; } this.forget(); }
  async endGroup() { await this.call("end"); }
  async removeMember(_groupId: string, userId: string) { await this.call("remove", { userId }); }
  async setMeetingPoint(_groupId: string, poiId: string | null) { await this.call("meeting", { poiId }); }
  async submitActivitySummary(input: ActivitySummaryInput) { await this.call("summary", input); }
  async loadLeaderboard(): Promise<ActivitySummaryRow[]> { return (await this.call<{ rows: ActivitySummaryRow[] }>("leaderboard")).rows; }
  async submitFeedback(input: FeedbackInput) { await this.call("feedback", { ...input, contactEmail: undefined }); }
  async logEvent(): Promise<void> { /* No analytics in the private test. */ }
  async deleteMyData() { if (this.pass()) await this.leaveGroup(); }

  forget() { clearLocal(PASS_KEY); clearLocal(SHARING_KEY); clearLocal(PRIVACY_KEY); this.waiting = null; }
}

export const serverBackend = new ServerBackend();
