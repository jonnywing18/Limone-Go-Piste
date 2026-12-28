/** The demo keeps its own memory, so trying it can never disturb a real group. Switching always reloads the page. */
function demoSuffix(): string {
  if (typeof window === "undefined") return "";
  if (new URLSearchParams(window.location.search).get("demo") === "true") return ":demo";
  try { return window.localStorage.getItem("get-piste:force-demo") === "true" ? ":demo" : ""; } catch { return ""; }
}
export const PROFILE_STORAGE_KEY = `get-piste:profile${demoSuffix()}`;
export const GROUP_STORAGE_KEY = `get-piste:group-id${demoSuffix()}`;
