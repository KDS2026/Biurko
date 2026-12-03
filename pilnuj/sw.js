/* Pilnuj — service worker: offline, akcje z powiadomień, udostępnianie, ponaglenia w tle. */
importScripts('js/store.js');

const CACHE = 'pilnuj-v2';
const ASSETS = ['./', 'index.html', 'style.css', 'js/extract.js', 'js/store.js', 'js/importers.js', 'js/app.js', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
    self.skipWaiting();
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('pilnuj-') && k !== CACHE).map(k => caches.delete(k)))));
    self.clients.claim();
});

self.addEventListener('fetch', e => {
    const url = new URL(e.request.url);
    // Web Share Target: Android → Udostępnij → Pilnuj (eksport czatu, mail, tekst)
    if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
        e.respondWith((async () => {
            const form = await e.request.formData();
            const file = form.get('file');
            await Store.set('shared', {
                title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '',
                file: file && file.size ? file : null, name: file && file.name ? file.name : null,
            });
            return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
        })());
        return;
    }
    if (e.request.method !== 'GET') return;
    if (url.origin !== location.origin) {
        e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
        return;
    }
    // Własne pliki: najpierw sieć (świeże wersje), offline z cache.
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
        .catch(() => caches.match(e.request, { ignoreSearch: true })));
});

async function refreshClients() {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cs.forEach(c => c.postMessage({ type: 'refresh' }));
    return cs;
}

self.addEventListener('notificationclick', e => {
    const id = e.notification.data && e.notification.data.id;
    e.notification.close();
    e.waitUntil((async () => {
        if (e.action === 'done' && id) { await Store.markDone(id); await refreshClients(); return; }
        if (e.action === 'snooze' && id) { await Store.snooze(id, 60); await refreshClients(); return; }
        const cs = await refreshClients();
        const target = new URL('./' + (id ? '?task=' + encodeURIComponent(id) : ''), self.registration.scope).href;
        const existing = cs.find(c => c.url.startsWith(self.registration.scope));
        if (existing) { await existing.focus(); try { await existing.navigate(target); } catch (err) {} }
        else await self.clients.openWindow(target);
    })());
});

// Ponaglenie przy zamkniętej apce — tam, gdzie przeglądarka na to pozwala (Chrome/Android, zainstalowana apka).
self.addEventListener('periodicsync', e => {
    if (e.tag === 'pilnuj-nag') e.waitUntil(Nag.run(self.registration));
});
// Gdyby kiedyś dołożyć serwer push — ten sam mechanizm.
self.addEventListener('push', e => { e.waitUntil(Nag.run(self.registration)); });
