/* Web Push and an explicitly saved twilight planner only. Provider data is never cached. */
const TWILIGHT_PATH = "/sky/observing-window";
const OFFLINE_CACHE = "aetherra-twilight-v1";
let twilightOperations = Promise.resolve();
const isTwilightCache = (name) => /^aetherra-twilight-v[0-9]+$/.test(name);

async function removeTwilightCaches(keep) {
  await Promise.all((await caches.keys())
    .filter((name) => isTwilightCache(name) && name !== keep)
    .map((name) => caches.delete(name)));
}

function staticFile(path) {
  return /^\/_next\/static\/[a-zA-Z0-9_./~-]+\.(?:js|css|woff2)$/.test(path) &&
    !path.split("/").some((part) => part === "." || part === "..");
}

function expectedAssetType(path, response) {
  const type = response.headers.get("content-type")?.split(";", 1)[0];
  if (path.endsWith(".js")) return type === "application/javascript" || type === "text/javascript";
  if (path.endsWith(".css")) return type === "text/css";
  return type === "font/woff2" || type === "application/octet-stream";
}

async function saveTwilight() {
  const request = { cache: "no-store", credentials: "omit", mode: "same-origin", redirect: "error",
    signal: AbortSignal.timeout(15_000) };
  const home = new URL(TWILIGHT_PATH, self.location.origin);
  const response = await fetch(home, request);
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html"))
    throw new Error("Twilight page unavailable");
  const html = await response.clone().text();
  const assets = [...new Set(
    [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)]
      .map((match) => match[1]).filter(staticFile),
  )];
  if (assets.length === 0 || assets.length > 48) throw new Error("Unsupported twilight asset list");
  const snapshot = await Promise.all(assets.map(async (path) => {
    const asset = await fetch(new URL(path, home), request);
    if (!asset.ok || !expectedAssetType(path, asset)) throw new Error("Twilight asset unavailable");
    return [path, asset];
  }));
  const cache = await caches.open(OFFLINE_CACHE);
  // Publish the saved document last. A failed asset fetch leaves any existing
  // saved copy alone; the keys of build assets are immutable.
  await Promise.all(snapshot.map(([path, asset]) => cache.put(path, asset)));
  await cache.put(home, response);
  const current = new Set([home.href, ...assets.map((path) => new URL(path, home).href)]);
  await Promise.all((await cache.keys()).filter(({ url }) => !current.has(url)).map((entry) => cache.delete(entry)));
  await removeTwilightCaches(OFFLINE_CACHE);
}

self.addEventListener("message", (event) => {
  if (!event.ports[0] || !event.source?.url) return;
  const source = new URL(event.source.url);
  if (source.origin !== self.location.origin || source.pathname !== TWILIGHT_PATH || source.search) return;
  const action = event.data;
  if (action !== "save-twilight" && action !== "remove-twilight") return;
  const port = event.ports[0];
  const operation = twilightOperations.then(() =>
    action === "save-twilight" ? saveTwilight() : removeTwilightCaches(),
  );
  // A failed operation must not prevent a later tab from saving or removing.
  twilightOperations = operation.catch(() => {});
  event.waitUntil(operation.then(() => port.postMessage(true), () => port.postMessage(false)));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search) return;
  if (request.mode === "navigate" && url.pathname === TWILIGHT_PATH) {
    event.respondWith((async () => {
      const retained = await caches.match(request, { cacheName: OFFLINE_CACHE });
      if (!retained) return fetch(request);
      try {
        const response = await fetch(request, { signal: AbortSignal.timeout(3_000) });
        return response.status >= 500 ? retained : response;
      } catch { return retained; }
    })());
  } else if (staticFile(url.pathname)) {
    event.respondWith((async () => (await caches.match(request, { cacheName: OFFLINE_CACHE })) ?? fetch(request))());
  }
});
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  let data = { title: "AETHERRA", body: "Launch update", url: "/launches", tag: "aetherra" };
  try { data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, tag: data.tag, icon: "/icon.svg", badge: "/icon.svg", data: { url: data.url } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const fallback = new URL("/launches", self.location.origin);
  let target = fallback;
  const destination = event.notification.data?.url;
  if (typeof destination === "string" && destination) {
    try {
      const url = new URL(destination, fallback.origin);
      if (url.origin === fallback.origin && url.protocol === fallback.protocol) target = url;
    } catch {
      // Use the launch list if the notification contains an invalid URL.
    }
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => client.url === target.href);
    if (existing) return existing.focus();
    return self.clients.openWindow(target.href);
  })());
});
self.addEventListener("pushsubscriptionchange", () => { /* client re-subscribes on next visit */ });
