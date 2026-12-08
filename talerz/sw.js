/* Talerz — service worker: działa offline. */
const CACHE = 'talerz-v2';
const ASSETS = ['./', 'index.html', 'style.css', 'js/data.js', 'js/calc.js', 'js/photo.js', 'js/app.js', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
    self.skipWaiting();
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('talerz-') && k !== CACHE).map(k => caches.delete(k)))));
    self.clients.claim();
});
// Najpierw sieć (świeże wersje), offline z cache.
self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
        .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
