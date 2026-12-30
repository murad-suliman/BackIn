// Keeps the scan page on a barber's phone, so it opens without internet. It stores that page and its files only:
// never an answer from /api, so no customer data.
const CACHE = "scan";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// The page says which files it uses. Files of older releases are dropped.
self.addEventListener("message", (event) => {
  const { page, files } = event.data;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const fresh = await fetch(page).catch(() => null);
      if (!fresh || !fresh.ok || fresh.redirected) return; // offline or signed out: keep what is there
      await Promise.all(files.map(async (file) => (await cache.match(file)) || cache.add(file)));
      await cache.put(page, fresh);
      const keep = new Set([page, ...files]);
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        if (!keep.has(url.pathname + url.search)) await cache.delete(request);
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate" && /^\/shops\/[^/]+\/scan$/.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(request).then((saved) => saved || fetch(request)));
  }
});
