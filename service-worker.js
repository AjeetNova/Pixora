const CACHE_NAME = "pixora-shell-v8";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./script.js",
  "./js/firebase.js",
  "./js/auth.js",
  "./js/cloud-storage.js",
  "./js/sync-manager.js",
  "./js/cloud-gallery.js",
  "./js/storage.js",
  "./js/gallery.js",
  "./js/photo-actions.js",
  "./js/favorites.js",
  "./js/albums.js",
  "./js/search.js",
  "./js/trash.js",
  "./manifest.webmanifest",
  "./assets/logo.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("pixora-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }))
  );
});
