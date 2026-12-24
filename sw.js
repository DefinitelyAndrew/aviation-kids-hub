/* Aero Academy service worker: keeps the app shell ready for the iPad home screen app and for offline use. */
'use strict';

const CACHE = 'aero-academy-v6';
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/data.js',
  'js/stats.js',
  'js/guard.js',
  'js/quiz-key.js',
  'js/quiz.js',
  'js/app.js',
  'data/channel-playlists.json',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(req, url));
});

/* Use the network first so updates show at once. Use the cache when offline. */
async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  const key = new Request(url.origin + url.pathname);
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const copy = res.clone();
      cache.put(key, copy).catch(() => {});
    }
    return res;
  } catch (e) {
    const cached = await cache.match(key);
    if (cached) return cached;
    if (req.mode === 'navigate') {
      const shell = (await cache.match(new Request(self.registration.scope))) ||
                    (await cache.match(new Request(self.registration.scope + 'index.html')));
      if (shell) return shell;
    }
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}
