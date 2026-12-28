import type { GeolocationStatus } from "@/hooks/useGeolocation";

export function useGeolocationPermissionCopy(status: GeolocationStatus): string {
  switch (status) {
    case "granted":
      return "Location is on.";
    case "denied":
      return "Location was denied — you can still preview the group, but friends won't see you on the map until it's re-enabled in your browser settings.";
    case "unavailable":
      return "Location isn't available right now, but you can carry on and retry later.";
    default:
      return "";
  }
}
