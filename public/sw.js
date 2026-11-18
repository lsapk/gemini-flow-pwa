// Cache public assets only. Never persist auth, API, user data or OAuth callbacks.
const CACHE = "deepflow-public-v7";
const SHELL = [
  "/offline.html",
  "/manifest.json",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
];
const PRIVATE_PATH = /^\/(?:api|auth|rest|storage|functions|oauth|update-password|reset-password)(?:\/|$)/;

const matchPublic = (request) => caches.open(CACHE).then((cache) => cache.match(request));
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                name !== CACHE &&
                (name.startsWith("deepflow-") || name === "icon-cache-v1"),
            )
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    request.headers.has("authorization") ||
    url.search ||
    PRIVATE_PATH.test(url.pathname)
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await matchPublic("/offline.html").catch(() => undefined)) ||
          new Response("Connexion indisponible", { status: 503 }),
      ),
    );
    return;
  }
  if (SHELL.includes(url.pathname))
    event.respondWith(matchPublic(request).catch(() => undefined).then((cached) => cached || fetch(request)));
});
