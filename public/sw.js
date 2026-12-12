// XI Libyan Fantasy service worker: keeps the app's files and badges cached, and shows the last
// copy of a page when there is no connection. Live data always comes from the network first.
const STATIC = "xi-static-v1";
const PAGES = "xi-pages-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== STATIC && k !== PAGES).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/cron")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/api/img") || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.open(STATIC).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone()).then(() => trim(STATIC, 400));
      return res;
    }));
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(PAGES).then((cache) => cache.put(req, copy)).then(() => trim(PAGES, 40));
      }
      return res;
    }).catch(async () => (await caches.match(req)) || (await caches.match("/")) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })));
  }
});
