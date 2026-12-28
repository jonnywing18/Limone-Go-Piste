/**
 * Pilot-wide tunables. Keep every hard limit and timing threshold here
 * rather than scattered as magic numbers through components.
 */

export const GROUP_LIMITS = {
  /** Default session lifetime for a ski group. */
  durationHours: 12,
  maxDurationHours: 24 * 8,
  /** Safety valve for a small free server. */
  maxGroups: 200,
  /** Wrong codes allowed per connection every ten minutes, enforced by the server. */
  maxInviteMissesPerWindow: 25,
  maxMembers: 20,
  inviteCodeLength: 6,
  inviteCodeAlphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", // no 0/O/1/I ambiguity
} as const;

export const LOCATION_UPDATE_POLICY = {
  /** Geolocation watch options while a user is actively sharing. */
  highAccuracyEnabled: true,
  /** Target device sampling interval while the user is moving. */
  movingSampleIntervalMs: 5_000,
  /** Target device sampling interval while the user is stationary. */
  stationarySampleIntervalMs: 20_000,
  /** Speed (km/h) above which a user is considered "moving" for sampling purposes. */
  movingSpeedThresholdKmh: 2,
  /** Force an immediate update if the user has moved at least this far since the last accepted point. */
  materialMovementMetres: 15,
  /** Minimum time between writes to the backend, regardless of sample rate (battery/DB protection). */
  serverWriteThrottleMs: 8_000,
} as const;

export const FRESHNESS_THRESHOLDS_SEC = {
  liveMaxAgeSec: 45,
  staleMaxAgeSec: 300,
} as const;

export const GPS_FILTER = {
  maxAccuracyMetres: 100,
  /** Points older than this are rejected outright as stale reads. */
  maxTimestampAgeMs: 5 * 60 * 1000,
  /** Anything faster than this is not achievable while skiing/riding a lift and is treated as a jump. */
  maxPlausibleSpeedKmh: 140,
  /** Single-point spikes faster than this are rejected even if not a coordinate "jump". */
  speedSpikeRejectKmh: 160,
  /** Two points closer together than this in time+space are treated as duplicates. */
  duplicateWindowMs: 1_000,
  duplicateDistanceMetres: 1,
  /** Altitude changes smaller than this within a short window are treated as GPS noise, not descent. */
  verticalNoiseBandMetres: 3,
  /** Rolling average window size for smoothing. */
  smoothingWindowSize: 5,
} as const;

export const PRIVACY_LIMITS = {
  radiusOptionsMetres: [0, 50] as const,
  /** How often the fuzzed-offset direction rotates, so it doesn't reveal a fixed true position over time. */
  offsetRotationIntervalMs: 5 * 60 * 1000,
} as const;

export const TRACKING_LIMITS = {
  maxRawTrackPointsPerUser: 20_000,
  /** Reject a single-sample top-speed candidate unless corroborated by the previous sample. */
  topSpeedSpikeToleranceKmh: 15,
} as const;

export const FEEDBACK_LIMITS = {
  maxCommentLength: 1_000,
} as const;

export const ROUTE_LIMITS = {
  /** Don't recalc a friend-route more often than this even if they keep moving. */
  minRecalculationIntervalMs: 20_000,
  /** ...unless they've moved at least this far from the point the route was calculated for. */
  minRecalculationDistanceMetres: 150,
  /** Uncertainty band applied to raw ETA minutes before rounding to a range. */
  etaUncertaintyFraction: 0.35,
} as const;

export const WEATHER_LIMITS = {
  cacheTtlMs: 20 * 60 * 1000,
} as const;

export const MARKER_COLORS = ["#FF7A29", "#38BDF8", "#34D399", "#F472B6", "#FBBF24", "#A78BFA", "#F87171", "#A3E635"];
