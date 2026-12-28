"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getBackend } from "@/lib/backend";
import { ServerError, privacyRadiusWanted, serverBackend, sharingWanted } from "@/lib/backend/serverBackend";
import { useKeepAwake } from "@/hooks/useKeepAwake";
import { useResortStatus, type ResortStatusState } from "@/hooks/useResortStatus";
import type {
  ActivitySummaryRow,
  CreateGroupInput,
  FeedbackInput,
  GroupPreview,
  JoinGroupInput,
  SkiBackend,
} from "@/lib/backend/types";
import { demoSimulator } from "@/lib/demo/simulator";
import { LocationPublisher } from "@/lib/location/pipeline";
import { queueTrackPoint } from "@/lib/offline/db";
import { applyPrivacyRadius } from "@/lib/geo/privacy";
import { SkiTracker, type StatsSnapshot } from "@/lib/stats/tracker";
import { useGeolocation, type GeolocationState } from "@/hooks/useGeolocation";
import { readLocal, writeLocal, clearLocal } from "@/lib/storage/local";
import { PROFILE_STORAGE_KEY as PROFILE_KEY, GROUP_STORAGE_KEY as GROUP_KEY } from "@/lib/storage/keys";
import { graphIndex } from "@/lib/routing/graphInstance";
import { calculateRouteOptions, levelForAbility, shouldRecalculateRoute, type RouteLevel, type RouteOptions } from "@/lib/routing/router";
import type { RegionId } from "@/lib/config/regions";
import { REGIONS } from "@/lib/config/regions";
import type {
  Ability,
  FilteredLocationSample,
  GroupMemberSummary,
  MemberLocation,
  RawLocationSample,
  RouteFailure,
  RouteResult,
  SkiGroupSummary,
} from "@/types";

const UNITS_KEY = "get-piste:units";
const BATTERY_SAVER_KEY = "get-piste:battery-saver";
const LAST_STATE_KEY = "gopiste:last-state";
const LOCATION_ON_KEY = "gopiste:location-on";
const TRACKER_KEY = "gopiste:tracker";
const DAY_DONE_KEY = "gopiste:day-done";
const AWAKE_KEY = "gopiste:keep-awake";
const today = () => new Date().toDateString();

export type UnitSystem = "metric" | "imperial";

export interface CurrentRoute {
  result: RouteResult;
  level: RouteLevel;
  destinationLabel: string;
  destination: { lon: number; lat: number };
  geoJsonFeature: GeoJSON.Feature<GeoJSON.LineString>;
  calculatedAtMs: number;
  /** Set when routing to a person, so the route can follow them. */
  friendId: string | null;
  from: { lon: number; lat: number };
}

export interface Profile {
  displayName: string;
  ability: Ability;
  defaultRegion: RegionId;
  markerColor: string;
}

interface SessionValue {
  backend: SkiBackend;
  userId: string | null;
  initializing: boolean;
  profile: Profile | null;
  group: SkiGroupSummary | null;
  members: GroupMemberSummary[];
  locations: MemberLocation[];
  connectionState: "connected" | "connecting" | "disconnected";
  trackingActive: boolean;
  statsSnapshot: StatsSnapshot;
  geolocation: GeolocationState;
  selfSource: "simulated" | "device";
  mapRegion: RegionId;
  setMapRegion: (region: RegionId) => void;
  setSelfSource: (source: "simulated" | "device") => void;
  startGroup: (input: Omit<CreateGroupInput, "displayName" | "ability" | "defaultRegion" | "markerColor"> & Partial<Profile>) => Promise<void>;
  joinGroup: (code: string, input: Partial<Profile> & { role?: JoinGroupInput["role"] }) => Promise<void>;
  previewGroup: (code: string) => Promise<GroupPreview | null>;
  setSharingEnabled: (enabled: boolean) => Promise<void>;
  setPrivacyRadius: (metres: number) => Promise<void>;
  leaveGroup: () => Promise<void>;
  endGroup: () => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  setMeetingPoint: (poiId: string | null) => Promise<void>;
  startTracking: () => void;
  stopTrackingAndSubmit: () => Promise<void>;
  addManualRun: () => void;
  addManualLift: () => void;
  loadLeaderboard: () => Promise<ActivitySummaryRow[]>;
  submitFeedback: (input: Omit<FeedbackInput, "groupId" | "appVersion" | "platform" | "screen"> & { screen: string }) => Promise<void>;
  deleteMyData: () => Promise<void>;
  logEvent: (name: string, metadata?: Record<string, unknown>) => void;
  currentRoute: CurrentRoute | null;
  routeFailure: RouteFailure | null;
  computeRoute: (
    destination: { lon: number; lat: number },
    destinationLabel: string,
    level?: RouteLevel | null,
    friendId?: string | null
  ) => void;
  /** Easy, Medium and Hard choices for the destination last asked about. */
  routeOptions: RouteOptions | null;
  defaultRouteLevel: RouteLevel;
  clearRoute: () => void;
  units: UnitSystem;
  setUnits: (units: UnitSystem) => void;
  batterySaver: boolean;
  setBatterySaver: (enabled: boolean) => void;
  resort: ResortStatusState;
  keepAwake: boolean;
  setKeepAwake: (enabled: boolean) => void;
  screenHeld: boolean;
  screenHoldSupported: boolean;
  /** Shown once on the home screen after a group ends. */
  goneMessage: string | null;
}

const SessionContext = createContext<SessionValue | null>(null);

const DEFAULT_MARKER_COLOR = "#FF7A29";

function emptySnapshot(): StatsSnapshot {
  return {
    distanceMetres: 0,
    verticalDescentMetres: 0,
    movingSeconds: 0,
    topSpeedKmh: 0,
    highestAltitudeMetres: null,
    currentAltitudeMetres: null,
    currentSpeedKmh: null,
    estimatedRuns: 0,
    estimatedLifts: 0,
    classificationConfidence: "low",
    manualRunAdjustment: 0,
    manualLiftAdjustment: 0,
  };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const backend = useMemo(() => getBackend(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(() => readLocal<Profile>(PROFILE_KEY));
  const [groupId, setGroupId] = useState<string | null>(() => readLocal<string>(GROUP_KEY));
  const [group, setGroup] = useState<SkiGroupSummary | null>(null);
  const [members, setMembers] = useState<GroupMemberSummary[]>([]);
  const [locations, setLocations] = useState<MemberLocation[]>([]);
  const [connectionState, setConnectionState] = useState<"connected" | "connecting" | "disconnected">("connecting");
  const [trackingActive, setTrackingActive] = useState(false);
  const [statsSnapshot, setStatsSnapshot] = useState<StatsSnapshot>(emptySnapshot);
  const [selfSource, setSelfSourceState] = useState<"simulated" | "device">("simulated");
  const [mapRegion, setMapRegion] = useState<RegionId>("full");
  const [currentRoute, setCurrentRoute] = useState<CurrentRoute | null>(null);
  const [routeFailure, setRouteFailure] = useState<RouteFailure | null>(null);
  const [routeOptions, setRouteOptions] = useState<RouteOptions | null>(null);
  const [units, setUnitsState] = useState<UnitSystem>(() => readLocal<UnitSystem>(UNITS_KEY) ?? "metric");
  const [batterySaver, setBatterySaverState] = useState<boolean>(() => readLocal<boolean>(BATTERY_SAVER_KEY) ?? false);
  // True until the persisted session (if any) has had its first chance to load —
  // pages should show a loading state rather than redirecting away during this
  // window. Always starts `true` (matching what the server renders, since
  // localStorage isn't available during SSR) to avoid a hydration mismatch;
  // resolved to its real value in the effect below, after mount.
  const [initializing, setInitializing] = useState(true);

  const [goneMessage, setGoneMessage] = useState<string | null>(null);
  const [ownLocation, setOwnLocation] = useState<MemberLocation | null>(null);
  const [keepAwake, setKeepAwakeState] = useState<boolean>(() => readLocal<boolean>(AWAKE_KEY) ?? true);
  const resort = useResortStatus();

  const trackerRef = useRef(new SkiTracker());
  const publisherRef = useRef(new LocationPublisher());
  const groupIdRef = useRef<string | null>(groupId);

  useEffect(() => {
    groupIdRef.current = groupId;
  }, [groupId]);

  useEffect(() => {
    backend.ensureSession().then(({ userId }) => setUserId(userId));
  }, [backend]);

  /** Drops everything about a group that has ended, or that we're no longer in. */
  const forgetGroup = useCallback((message: string | null) => {
    if (backend.mode === "connected") serverBackend.forget();
    for (const key of [GROUP_KEY, LAST_STATE_KEY, LOCATION_ON_KEY, TRACKER_KEY, DAY_DONE_KEY]) clearLocal(key);
    groupIdRef.current = null;
    setGroupId(null);
    setGroup(null);
    setMembers([]);
    setLocations([]);
    setOwnLocation(null);
    setTrackingActive(false);
    setCurrentRoute(null);
    setGoneMessage(message);
  }, [backend]);

  const refresh = useCallback(async () => {
    if (!groupId) return;
    try {
      const state = await backend.loadGroupState(groupId);
      if (groupIdRef.current !== groupId) return;
      setGroup(state.group);
      setMembers(state.members);
      setLocations(state.locations);
    } catch (error) {
      if (error instanceof ServerError && error.isFinal) return forgetGroup(error.message);
      // No signal: show who was where when we last heard, clearly aged.
      const saved = readLocal<{ groupId: string; group: SkiGroupSummary; members: GroupMemberSummary[]; locations: MemberLocation[] }>(LAST_STATE_KEY);
      if (saved?.groupId === groupId && saved.group.expiresAtMs > Date.now()) {
        setGroup((g) => g ?? saved.group);
        setMembers((m) => (m.length ? m : saved.members));
        setLocations((l) => (l.length ? l : saved.locations));
      }
      setConnectionState("disconnected");
    }
  }, [backend, groupId, forgetGroup]);

  useEffect(() => {
    if (backend.mode === "connected" && groupId && group?.id === groupId) writeLocal(LAST_STATE_KEY, { groupId, group, members, locations });
  }, [backend.mode, groupId, group, members, locations]);

  useEffect(() => {
    let cancelled = false;
    // Deferred a tick so the eventual setState calls aren't synchronous
    // within this effect's own execution.
    queueMicrotask(() => {
      if (!groupId) {
        if (!cancelled) setInitializing(false);
        return;
      }
      refresh().finally(() => {
        if (!cancelled) setInitializing(false);
      });
    });
    return () => {
      cancelled = true;
    };
    // Only re-run this "first load" gate for the initial groupId value —
    // refresh() itself is called again elsewhere (subscriptions, actions).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    const unsubscribe = backend.subscribeToGroup(groupId, {
      onMembersChanged: setMembers,
      onLocationsChanged: setLocations,
      onGroupChanged: setGroup,
      onGroupGone: forgetGroup,
      onConnectionStateChanged: setConnectionState,
    });
    return unsubscribe;
  }, [backend, groupId, forgetGroup]);

  // Resuming a persisted demo session (e.g. after a page reload) starts a
  // fresh DemoSimulator module instance — re-register "you" and restart its
  // tick loop, otherwise every skier (including "you") would sit frozen at
  // lastAccepted: null until a brand-new group is created.
  useEffect(() => {
    if (backend.mode !== "demo" || !groupId || !userId || !profile) return;
    demoSimulator.addOrUpdateSelf(userId, profile.displayName, profile.ability, profile.markerColor, profile.defaultRegion);
    demoSimulator.setSelfSource(userId, selfSource);
    demoSimulator.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend.mode, groupId, userId, profile]);

  const feedTracker = useCallback((sample: FilteredLocationSample) => {
    if (!trackingActive) return;
    trackerRef.current.addSample(sample);
    setStatsSnapshot(trackerRef.current.snapshot());
    const gId = groupIdRef.current;
    if (gId && backend.mode === "demo") {
      void queueTrackPoint(gId, {
        latitude: sample.latitude,
        longitude: sample.longitude,
        altitudeMetres: sample.altitudeMetres,
        speedKmh: sample.speedMetresPerSecond != null ? sample.speedMetresPerSecond * 3.6 : null,
        accuracyMetres: sample.accuracyMetres,
        recordedAtMs: sample.timestampMs,
        clientPointId: `${userId ?? "me"}-${sample.timestampMs}`,
      });
    }
  }, [backend.mode, trackingActive, userId]);

  // Demo Mode: when "you" are simulated, feed personal stats from the
  // simulator's own (already-filtered, unfuzzed) output for this user.
  useEffect(() => {
    if (backend.mode !== "demo" || selfSource !== "simulated" || !userId) return;
    return demoSimulator.subscribe((event) => {
      if (event.type === "location" && event.userId === userId) {
        const loc = event.location;
        feedTracker({
          latitude: loc.latitude,
          longitude: loc.longitude,
          accuracyMetres: loc.accuracyMetres,
          altitudeMetres: loc.altitudeMetres,
          altitudeAccuracyMetres: null,
          speedMetresPerSecond: loc.speedKmh != null ? loc.speedKmh / 3.6 : null,
          headingDegrees: loc.headingDegrees,
          timestampMs: loc.recordedAtMs,
          altitudeSource: loc.altitudeSource,
          confidence: "normal",
        });
      }
    });
  }, [backend.mode, selfSource, userId, feedTracker]);

  /** The only path from this phone's GPS to the group. The blur is applied before anything is sent. */
  const lastAcceptedRef = useRef<FilteredLocationSample | null>(null);
  const sendPosition = useCallback((gId: string, a: FilteredLocationSample) => {
    const at = applyPrivacyRadius(userId ?? "me", { lon: a.longitude, lat: a.latitude }, privacyRadiusWanted());
    void backend.upsertMyLocation(gId, {
      latitude: at.lat, longitude: at.lon, altitudeMetres: a.altitudeMetres ?? 0, altitudeSource: a.altitudeSource,
      speedKmh: a.speedMetresPerSecond != null ? a.speedMetresPerSecond * 3.6 : null, headingDegrees: a.headingDegrees, accuracyMetres: a.accuracyMetres, recordedAtMs: a.timestampMs,
    });
  }, [backend, userId]);

  // If the server has lost our position (it restarted, or a send failed), send the last one again,
  // so someone standing still at the bar doesn't vanish. Its true age goes with it.
  useEffect(() => {
    const last = lastAcceptedRef.current;
    if (backend.mode !== "connected" || !groupId || !userId || !last || !sharingWanted()) return;
    if (!members.some((m) => m.userId === userId && m.sharingEnabled) || locations.some((l) => l.userId === userId)) return;
    if (Date.now() - last.timestampMs < 9 * 60_000) sendPosition(groupId, last);
  }, [backend.mode, groupId, userId, members, locations, sendPosition]);

  const onGeolocationSample = useCallback(
    (raw: RawLocationSample) => {
      const result = publisherRef.current.ingest(raw);
      if (!result.accepted) return;
      feedTracker(result.accepted);

      const gId = groupIdRef.current;
      if (!gId) return;
      const live = backend.mode === "connected";
      if (live) {
        lastAcceptedRef.current = result.accepted;
        // Your own marker and your routes use the true position, straight from this phone.
        const a = result.accepted;
        setOwnLocation({
          userId: userId ?? "me", groupId: gId, latitude: a.latitude, longitude: a.longitude, altitudeMetres: a.altitudeMetres ?? 0, altitudeSource: a.altitudeSource,
          speedKmh: a.speedMetresPerSecond != null ? a.speedMetresPerSecond * 3.6 : null, headingDegrees: a.headingDegrees, accuracyMetres: a.accuracyMetres,
          recordedAtMs: a.timestampMs, updatedAtMs: a.timestampMs, privacyRadiusMetres: 0,
        });
        if (!sharingWanted()) return;
      }
      if (!result.shouldWriteToServer) return;

      if (live) return sendPosition(gId, result.accepted);
      const radius = members.find((m) => m.userId === userId)?.privacyRadiusMetres ?? 0;
      const fuzzed = applyPrivacyRadius(userId ?? "me", { lon: result.accepted.longitude, lat: result.accepted.latitude }, radius);

      void backend.upsertMyLocation(gId, {
        latitude: fuzzed.lat,
        longitude: fuzzed.lon,
        altitudeMetres: result.accepted.altitudeMetres ?? 0,
        altitudeSource: result.accepted.altitudeSource,
        speedKmh: result.accepted.speedMetresPerSecond != null ? result.accepted.speedMetresPerSecond * 3.6 : null,
        headingDegrees: result.accepted.headingDegrees,
        accuracyMetres: result.accepted.accuracyMetres,
        recordedAtMs: result.accepted.timestampMs,
      });
    },
    [backend, feedTracker, members, userId, sendPosition]
  );

  const geolocation = useGeolocation(
    backend.mode === "connected" || selfSource === "device" ? onGeolocationSample : undefined
  );

  // Pick up where we left off if the phone's browser reloaded the page.
  const requestLocation = geolocation.requestPermission;
  useEffect(() => {
    if (backend.mode !== "connected" || !groupId || readLocal<string>(LOCATION_ON_KEY) !== groupId) return;
    const timer = setTimeout(requestLocation, 0);
    return () => clearTimeout(timer);
  }, [backend.mode, groupId, requestLocation]);

  // Recording starts by itself once GPS is on, and carries on after a reload.
  useEffect(() => {
    if (backend.mode !== "connected" || !groupId) return;
    if (geolocation.status === "requesting" || geolocation.status === "granted") writeLocal(LOCATION_ON_KEY, groupId);
    if (geolocation.status === "denied") clearLocal(LOCATION_ON_KEY);
    if (geolocation.status !== "granted") return;
    if (trackingActive || readLocal<string>(DAY_DONE_KEY) === today()) return;
    const saved = readLocal<{ day: string; data: string }>(TRACKER_KEY);
    trackerRef.current.reset();
    if (saved?.day === today()) trackerRef.current.restore(saved.data);
    queueMicrotask(() => { setStatsSnapshot(trackerRef.current.snapshot()); setTrackingActive(true); });
  }, [backend.mode, groupId, geolocation.status, trackingActive]);

  useEffect(() => {
    if (backend.mode !== "connected" || !trackingActive) return;
    const save = () => writeLocal(TRACKER_KEY, { day: today(), data: trackerRef.current.serialise() });
    const timer = setInterval(save, 15_000);
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => { clearInterval(timer); window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", save); };
  }, [backend.mode, trackingActive]);

  const screen = useKeepAwake(keepAwake && Boolean(groupId) && (geolocation.status === "granted" || trackingActive));

  const shownLocations = useMemo(() => {
    if (backend.mode !== "connected" || !ownLocation) return locations;
    return [...locations.filter((l) => l.userId !== userId), { ...ownLocation, userId: userId ?? ownLocation.userId }];
  }, [backend.mode, locations, ownLocation, userId]);

  const startGroup: SessionValue["startGroup"] = useCallback(
    async (input) => {
      const nextProfile: Profile = {
        displayName: input.displayName ?? profile?.displayName ?? "Skier",
        ability: input.ability ?? profile?.ability ?? "intermediate",
        defaultRegion: input.defaultRegion ?? "full",
        markerColor: input.markerColor ?? profile?.markerColor ?? DEFAULT_MARKER_COLOR,
      };
      const result = await backend.createGroup({
        displayName: nextProfile.displayName,
        ability: nextProfile.ability,
        defaultRegion: nextProfile.defaultRegion,
        markerColor: nextProfile.markerColor,
        groupName: input.groupName,
        regionScope: input.regionScope,
        durationHours: input.durationHours,
      });
      setGoneMessage(null);
      setUserId(result.userId);
      groupIdRef.current = result.groupId;
      setProfile(nextProfile);
      writeLocal(PROFILE_KEY, nextProfile);
      setGroupId(result.groupId);
      writeLocal(GROUP_KEY, result.groupId);
      setMapRegion(result.regionScope);
      void backend.logEvent("group_created", { regionScope: result.regionScope });
    },
    [backend, profile]
  );

  const joinGroup: SessionValue["joinGroup"] = useCallback(
    async (code, input) => {
      const nextProfile: Profile = {
        displayName: input.displayName ?? profile?.displayName ?? "Skier",
        ability: input.ability ?? profile?.ability ?? "intermediate",
        defaultRegion: input.defaultRegion ?? "full",
        markerColor: input.markerColor ?? profile?.markerColor ?? "#38BDF8",
      };
      const result = await backend.joinGroupByCode({
        code,
        displayName: nextProfile.displayName,
        ability: nextProfile.ability,
        defaultRegion: nextProfile.defaultRegion,
        markerColor: nextProfile.markerColor,
        role: input.role,
      });
      setGoneMessage(null);
      setUserId(result.userId);
      groupIdRef.current = result.groupId;
      setProfile(nextProfile);
      writeLocal(PROFILE_KEY, nextProfile);
      setGroupId(result.groupId);
      writeLocal(GROUP_KEY, result.groupId);
      setMapRegion(result.regionScope);
      void backend.logEvent("group_joined", { regionScope: result.regionScope });
    },
    [backend, profile]
  );

  const previewGroup = useCallback(async (code: string) => backend.getGroupPreview(code), [backend]);

  const setSharingEnabled = useCallback(
    async (enabled: boolean) => {
      if (!groupId) return;
      // Show the change at once; the phone has already stopped sending by the time this returns.
      setMembers((all) => all.map((m) => (m.userId === userId ? { ...m, sharingEnabled: enabled } : m)));
      if (enabled) publisherRef.current.sendNext();
      await backend.setSharingEnabled(groupId, enabled);
      if (enabled && backend.mode === "connected" && lastAcceptedRef.current) sendPosition(groupId, lastAcceptedRef.current);
      await refresh();
    },
    [backend, groupId, refresh, userId, sendPosition]
  );

  const setPrivacyRadius = useCallback(
    async (metres: number) => {
      if (!groupId) return;
      publisherRef.current.sendNext();
      await backend.setPrivacyRadius(groupId, metres);
      if (backend.mode === "connected" && sharingWanted() && lastAcceptedRef.current) sendPosition(groupId, lastAcceptedRef.current);
      if (backend.mode === "demo" && userId) demoSimulator.setPrivacyRadius(userId, metres);
      await refresh();
    },
    [backend, groupId, refresh, userId, sendPosition]
  );

  const leaveGroup = useCallback(async () => {
    if (!groupId) return;
    await backend.leaveGroup(groupId);
    geolocation.stop();
    forgetGroup(null);
  }, [backend, groupId, geolocation, forgetGroup]);

  const endGroup = useCallback(async () => {
    if (!groupId) return;
    await backend.endGroup(groupId);
    if (backend.mode === "connected") {
      geolocation.stop();
      forgetGroup("Group ended. Everyone's positions have been deleted.");
    } else await refresh();
  }, [backend, groupId, refresh, geolocation, forgetGroup]);

  const removeMember = useCallback(
    async (memberId: string) => {
      if (!groupId) return;
      await backend.removeMember(groupId, memberId);
      await refresh();
    },
    [backend, groupId, refresh]
  );

  const setMeetingPoint = useCallback(
    async (poiId: string | null) => {
      if (!groupId) return;
      await backend.setMeetingPoint(groupId, poiId);
      await refresh();
      void backend.logEvent("meeting_point_selected", { poiId });
    },
    [backend, groupId, refresh]
  );

  const startTracking = useCallback(() => {
    clearLocal(DAY_DONE_KEY);
    clearLocal(TRACKER_KEY);
    trackerRef.current.reset();
    setStatsSnapshot(emptySnapshot());
    setTrackingActive(true);
    void backend.logEvent("tracking_started");
  }, [backend]);

  const stopTrackingAndSubmit = useCallback(async () => {
    setTrackingActive(false);
    writeLocal(DAY_DONE_KEY, today());
    clearLocal(TRACKER_KEY);
    const snapshot = trackerRef.current.snapshot();
    if (groupId) {
      await backend.submitActivitySummary({
        groupId,
        startedAtMs: Date.now() - snapshot.movingSeconds * 1000,
        endedAtMs: Date.now(),
        distanceMetres: snapshot.distanceMetres,
        verticalDescentMetres: snapshot.verticalDescentMetres,
        movingSeconds: snapshot.movingSeconds,
        highestAltitudeMetres: snapshot.highestAltitudeMetres,
        topSpeedKmh: snapshot.topSpeedKmh,
        estimatedRuns: snapshot.estimatedRuns,
        estimatedLifts: snapshot.estimatedLifts,
      });
    }
    void backend.logEvent("tracking_ended", { distanceMetres: snapshot.distanceMetres });
  }, [backend, groupId]);

  const addManualRun = useCallback(() => {
    trackerRef.current.addManualRun();
    setStatsSnapshot(trackerRef.current.snapshot());
  }, []);

  const addManualLift = useCallback(() => {
    trackerRef.current.addManualLift();
    setStatsSnapshot(trackerRef.current.snapshot());
  }, []);

  const loadLeaderboard = useCallback(async () => {
    if (!groupId) return [];
    return backend.loadLeaderboard(groupId);
  }, [backend, groupId]);

  const submitFeedback = useCallback(
    async (input: Omit<FeedbackInput, "groupId" | "appVersion" | "platform" | "screen"> & { screen: string }) => {
      await backend.submitFeedback({
        ...input,
        groupId,
        appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "pilot",
        platform: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
      });
      void backend.logEvent("feedback_submitted", { rating: input.rating, category: input.category });
    },
    [backend, groupId]
  );

  const deleteMyData = useCallback(async () => {
    await backend.deleteMyData();
    geolocation.stop();
    forgetGroup(null);
    clearLocal(PROFILE_KEY);
    setProfile(null);
  }, [backend, geolocation, forgetGroup]);

  const logEvent = useCallback((name: string, metadata?: Record<string, unknown>) => {
    void backend.logEvent(name, metadata);
  }, [backend]);

  const setSelfSource = useCallback(
    (source: "simulated" | "device") => {
      setSelfSourceState(source);
      if (backend.mode === "demo" && userId) demoSimulator.setSelfSource(userId, source);
    },
    [backend.mode, userId]
  );

  const defaultRouteLevel = levelForAbility(profile?.ability ?? "intermediate");

  const computeRoute = useCallback(
    (destination: { lon: number; lat: number }, destinationLabel: string, level: RouteLevel | null = null, friendId: string | null = null) => {
      const self = shownLocations.find((l) => l.userId === userId);
      if (!self) {
        setRouteFailure({ reason: "no-route", message: "Waiting for your own GPS position. Turn on location from the map if you haven't." });
        setCurrentRoute(null);
        setRouteOptions(null);
        return;
      }
      const from = { lon: self.longitude, lat: self.latitude };
      const outcome = calculateRouteOptions(graphIndex, { from, to: destination });
      if (!outcome.ok) {
        setCurrentRoute(null);
        setRouteOptions(null);
        setRouteFailure(outcome.failure);
        return;
      }
      setRouteFailure(null);
      setRouteOptions({ options: outcome.options, sameAs: outcome.sameAs });
      // Without an explicit choice, only ever show a route at the person's own level.
      const wanted = level ?? defaultRouteLevel;
      const route = outcome.options[wanted];
      setCurrentRoute(route && {
        result: route,
        level: wanted,
        destinationLabel,
        destination,
        geoJsonFeature: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.steps.flatMap((s) => s.geometry) } },
        calculatedAtMs: Date.now(),
        friendId,
        from,
      });
    },
    [shownLocations, userId, defaultRouteLevel]
  );

  // Keep a route honest while both of you move, wherever in the app you are.
  useEffect(() => {
    if (!currentRoute) return;
    const self = shownLocations.find((l) => l.userId === userId);
    const friend = currentRoute.friendId ? shownLocations.find((l) => l.userId === currentRoute.friendId) : null;
    const target = friend ? { lon: friend.longitude, lat: friend.latitude } : currentRoute.destination;
    const moved = shouldRecalculateRoute(currentRoute.destination, target, currentRoute.calculatedAtMs)
      || (self && shouldRecalculateRoute(currentRoute.from, { lon: self.longitude, lat: self.latitude }, currentRoute.calculatedAtMs));
    if (moved) queueMicrotask(() => computeRoute(target, currentRoute.destinationLabel, currentRoute.level, currentRoute.friendId));
  }, [shownLocations, userId, currentRoute, computeRoute]);

  const clearRoute = useCallback(() => {
    setCurrentRoute(null);
    setRouteOptions(null);
    setRouteFailure(null);
  }, []);

  const setUnits = useCallback((next: UnitSystem) => {
    setUnitsState(next);
    writeLocal(UNITS_KEY, next);
  }, []);

  const setBatterySaver = useCallback((enabled: boolean) => {
    setBatterySaverState(enabled);
    writeLocal(BATTERY_SAVER_KEY, enabled);
    publisherRef.current.setBatterySaver(enabled);
  }, []);

  const setKeepAwake = useCallback((enabled: boolean) => {
    setKeepAwakeState(enabled);
    writeLocal(AWAKE_KEY, enabled);
  }, []);

  useEffect(() => {
    publisherRef.current.setBatterySaver(batterySaver);
  }, [batterySaver]);

  const value: SessionValue = {
    backend,
    userId,
    initializing,
    profile,
    group,
    members,
    locations: shownLocations,
    connectionState,
    trackingActive,
    statsSnapshot,
    geolocation,
    selfSource,
    mapRegion,
    setMapRegion,
    setSelfSource,
    startGroup,
    joinGroup,
    previewGroup,
    setSharingEnabled,
    setPrivacyRadius,
    leaveGroup,
    endGroup,
    removeMember,
    setMeetingPoint,
    startTracking,
    stopTrackingAndSubmit,
    addManualRun,
    addManualLift,
    loadLeaderboard,
    submitFeedback,
    deleteMyData,
    logEvent,
    currentRoute,
    routeFailure,
    computeRoute,
    routeOptions,
    defaultRouteLevel,
    clearRoute,
    units,
    setUnits,
    batterySaver,
    setBatterySaver,
    resort,
    keepAwake,
    setKeepAwake,
    screenHeld: screen.held,
    screenHoldSupported: screen.supported,
    goneMessage,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within a SessionProvider");
  return ctx;
}

export function regionLabel(region: RegionId): string {
  return REGIONS[region].label;
}
