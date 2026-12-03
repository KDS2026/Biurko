/* Pilnuj — magazyn danych (IndexedDB) + logika natarczywego przypominania.
 * Wspólny dla strony i service workera (importScripts). Wszystko zostaje na urządzeniu. */
(function (root) {
    'use strict';
    const DB_NAME = 'pilnuj';
    const DB_VER = 1;
    let dbp = null;

    function db() {
        if (dbp) return dbp;
        dbp = new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VER);
            req.onupgradeneeded = () => {
                const d = req.result;
                if (!d.objectStoreNames.contains('tasks')) d.createObjectStore('tasks', { keyPath: 'id' });
                if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio', { keyPath: 'id' });
                if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'k' });
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return dbp;
    }
    async function tx(store, mode, fn) {
        const d = await db();
        return new Promise((resolve, reject) => {
            const t = d.transaction(store, mode);
            const s = t.objectStore(store);
            let result;
            Promise.resolve(fn(s)).then(r => { result = r; });
            t.oncomplete = () => resolve(result);
            t.onerror = () => reject(t.error);
        });
    }
    const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

    const DEFAULT_SETTINGS = {
        myNames: [],            // jak nazywam się w czatach / mailach (aliasy, adresy e-mail)
        quietFrom: 21,          // cisza nocna od (godz.)
        quietTo: 8,             // do (godz.)
        leadHours: 24,          // zaczynam przypominać tyle godzin przed terminem
        everyBefore: 180,       // co ile minut przed terminem
        everyOverdue: 60,       // co ile minut po terminie
        everyNoDate: 24 * 60,   // co ile minut, gdy brak terminu
        defaultHour: 10,
        sound: true,
    };

    const Store = {
        uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
        async allTasks() { return tx('tasks', 'readonly', s => reqP(s.getAll())); },
        async getTask(id) { return tx('tasks', 'readonly', s => reqP(s.get(id))); },
        async putTask(t) { t.updatedAt = new Date().toISOString(); await tx('tasks', 'readwrite', s => reqP(s.put(t))); return t; },
        async deleteTask(id) { await tx('tasks', 'readwrite', s => reqP(s.delete(id))); },
        async deleteAudio(id) { await tx('audio', 'readwrite', s => reqP(s.delete(id))); },
        async putAudio(id, blob, mime) { await tx('audio', 'readwrite', s => reqP(s.put({ id, blob, mime }))); },
        async getAudio(id) { return tx('audio', 'readonly', s => reqP(s.get(id))); },
        async get(k, def) { const r = await tx('kv', 'readonly', s => reqP(s.get(k))); return r ? r.v : def; },
        async set(k, v) { await tx('kv', 'readwrite', s => reqP(s.put({ k, v }))); },
        async settings() { return Object.assign({}, DEFAULT_SETTINGS, await Store.get('settings', {})); },
        async saveSettings(s) { await Store.set('settings', s); },

        newTask(p) {
            const now = new Date().toISOString();
            return Object.assign({
                id: Store.uid(),
                title: '',
                owner: 'me',          // me = ja mam to zrobić; other = ktoś mi obiecał, pilnuję
                who: null,            // kto obiecał / komu obiecałam
                due: null,            // ISO
                source: 'ręcznie',    // ręcznie | głos | whatsapp | e-mail | spotkanie
                sourceRef: null,      // np. nazwa czatu / temat maila
                quote: null,          // oryginalny fragment
                notes: '',
                hasAudio: false,
                createdAt: now,
                done: false,
                doneAt: null,
                snoozeUntil: null,
                lastNag: null,
                nagCount: 0,
            }, p);
        },

        async markDone(id) {
            const t = await Store.getTask(id); if (!t) return;
            t.done = true; t.doneAt = new Date().toISOString();
            await Store.putTask(t);
        },
        async snooze(id, minutes) {
            const t = await Store.getTask(id); if (!t) return;
            t.snoozeUntil = new Date(Date.now() + minutes * 60000).toISOString();
            await Store.putTask(t);
        },
    };

    // ---------- Natarczywość ----------
    const Nag = {
        inQuiet(now, s) {
            const h = now.getHours();
            if (s.quietFrom === s.quietTo) return false;
            return s.quietFrom > s.quietTo ? (h >= s.quietFrom || h < s.quietTo) : (h >= s.quietFrom && h < s.quietTo);
        },
        state(t, now = new Date()) {
            if (t.done) return 'done';
            if (!t.due) return 'nodate';
            const due = new Date(t.due);
            if (now >= due) return 'overdue';
            if (due - now < 24 * 3600e3) return 'soon';
            return 'later';
        },
        shouldNag(t, now, s) {
            if (t.done) return false;
            if (t.snoozeUntil && now < new Date(t.snoozeUntil)) return false;
            if (Nag.inQuiet(now, s)) return false;
            let interval;
            if (t.due) {
                const due = new Date(t.due);
                if (now < due - s.leadHours * 3600e3) return false;
                interval = now >= due ? s.everyOverdue : s.everyBefore;
            } else {
                interval = s.everyNoDate;
            }
            if (!t.lastNag) return true;
            return now - new Date(t.lastNag) >= interval * 60000;
        },
        text(t, now = new Date()) {
            const st = Nag.state(t, now);
            const head = t.owner === 'other'
                ? `Sprawdź: ${t.who || 'ktoś'} obiecał(a)`
                : (t.who ? `Obiecałaś (${t.who})` : 'Do zrobienia');
            let when = '';
            if (t.due) {
                const d = new Date(t.due);
                const diff = d - now;
                if (st === 'overdue') {
                    const h = Math.floor(-diff / 3600e3);
                    when = h >= 48 ? `⚠ po terminie ${Math.floor(h / 24)} dni` : h >= 1 ? `⚠ po terminie ${h} h` : '⚠ termin minął';
                } else {
                    const h = Math.round(diff / 3600e3);
                    when = h <= 1 ? 'termin za mniej niż godzinę' : h < 24 ? `termin za ${h} h` : `termin ${d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}`;
                }
            }
            const repeat = t.nagCount >= 2 ? ` · przypominam ${t.nagCount + 1}. raz` : '';
            return { title: `${head}${when ? ' — ' + when : ''}`, body: t.title + repeat };
        },
        /** Sprawdza wszystkie zadania, pokazuje powiadomienia przez rejestrację SW. Zwraca listę ponagleń. */
        async run(registration, now = new Date()) {
            const s = await Store.settings();
            const tasks = await Store.allTasks();
            const fired = [];
            for (const t of tasks) {
                if (!Nag.shouldNag(t, now, s)) continue;
                const { title, body } = Nag.text(t, now);
                if (registration && root.Notification && Notification.permission === 'granted') {
                    try {
                        await registration.showNotification(title, {
                            body,
                            tag: 'pilnuj-' + t.id,
                            renotify: true,
                            requireInteraction: true,
                            icon: 'icons/icon-192.png',
                            badge: 'icons/icon-192.png',
                            data: { id: t.id },
                            actions: [
                                { action: 'done', title: '✓ Zrobione' },
                                { action: 'snooze', title: 'Za godzinę' },
                            ],
                        });
                    } catch (e) { /* np. brak wsparcia akcji */ }
                }
                t.lastNag = now.toISOString();
                t.nagCount = (t.nagCount || 0) + 1;
                await Store.putTask(t);
                fired.push(t);
            }
            const open = tasks.filter(t => !t.done && ['overdue', 'soon'].includes(Nag.state(t, now))).length;
            try { if (root.navigator && navigator.setAppBadge) open ? navigator.setAppBadge(open) : navigator.clearAppBadge(); } catch (e) {}
            return fired;
        },
    };

    root.Store = Store;
    root.Nag = Nag;
    root.PILNUJ_DEFAULTS = DEFAULT_SETTINGS;
})(typeof self !== 'undefined' ? self : this);
