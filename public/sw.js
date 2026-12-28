/**
 * GoPiste service worker: keeps the app opening, and the map drawing, when the
 * signal goes. Group positions and lift status are never cached here.
 */
const APP = "gopiste-app-v1", TILES = "gopiste-tiles-v1";
const PAGES = ["/", "/map", "/group", "/route", "/lifts", "/places", "/stats", "/settings", "/manifest.webmanifest", "/icons/icon.svg", "/maplibre/maplibre-gl-worker.mjs", "/maplibre/maplibre-gl-shared.mjs"];
const TILE_HOST = "tiles.openfreemap.org", MAX_TILES = 700;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP).then((c) => Promise.allSettled(PAGES.map((p) => c.add(p)))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== APP && k !== TILES).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

async function save(cacheName, key, response) {
  if (!response || !response.ok) return;
  const cache = await caches.open(cacheName);
  await cache.put(key, response);
  if (cacheName !== TILES) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map((k) => cache.delete(k)));
}

async function cacheFirst(event, cacheName) {
  const hit = await caches.match(event.request);
  if (hit) return hit;
  const response = await fetch(event.request);
  event.waitUntil(save(cacheName, event.request, response.clone()));
  return response;
}

/** Try the network briefly; on a dead or crawling signal use the saved copy. */
async function networkFirst(event, key, fallback) {
  const cached = await caches.match(key);
  const network = fetch(event.request).then((r) => { event.waitUntil(save(APP, key, r.clone())); return r; });
  if (!cached) return network.catch(async (e) => (fallback && (await caches.match(fallback))) || Promise.reject(e));
  network.catch(() => {});
  return Promise.race([network.catch(() => cached), new Promise((done) => setTimeout(() => done(cached), 4000))]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.hostname === TILE_HOST) {
    // Styles name dated tile sets, so refresh them; the tiles themselves never change.
    event.respondWith(url.pathname.startsWith("/styles") || /^\/planet$/.test(url.pathname) ? networkFirst(event, request.url) : cacheFirst(event, TILES));
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/maplibre/")) { event.respondWith(cacheFirst(event, APP)); return; }
  if (request.mode === "navigate") { event.respondWith(networkFirst(event, url.origin + url.pathname, "/")); return; }
  if (url.searchParams.has("_rsc")) event.respondWith(networkFirst(event, `${url.origin}${url.pathname}?_rsc=${request.headers.get("next-router-prefetch") ? "p" : "f"}`));
});
