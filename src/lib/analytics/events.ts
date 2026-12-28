/**
 * Pilot product-analytics event names. Every event goes through
 * backend.logEvent(name, metadata) — metadata must never contain raw
 * latitude/longitude (see PRIVACY.md).
 */
export const PILOT_EVENTS = {
  landingViewed: "landing_viewed",
  demoOpened: "demo_opened",
  groupCreated: "group_created",
  inviteShared: "invite_shared",
  groupJoined: "group_joined",
  locationPermissionGranted: "location_permission_granted",
  locationPermissionDenied: "location_permission_denied",
  firstLocationReceived: "first_location_received",
  friendSelected: "friend_selected",
  routeRequested: "route_requested",
  routeGenerated: "route_generated",
  routeFailed: "route_failed",
  meetingPointSelected: "meeting_point_selected",
  trackingStarted: "tracking_started",
  trackingEnded: "tracking_ended",
  feedbackSubmitted: "feedback_submitted",
} as const;

export type PilotEventName = (typeof PILOT_EVENTS)[keyof typeof PILOT_EVENTS];
