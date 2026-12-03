/* Pilnuj — interfejs. */
(function () {
    'use strict';
    const $ = s => document.querySelector(s);
    const $$ = s => [...document.querySelectorAll(s)];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    let settings = null;
    let filter = 'open';
    let swReg = null;
    let reviewItems = [];
    let reviewMeta = {};
    let editingId = null;
    let currentAudio = null; // { blob, mime } z ostatniego nagrania

    // ---------- Daty ----------
    const pad = n => String(n).padStart(2, '0');
    function toLocalInput(iso) { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
    function fromLocalInput(v) { return v ? new Date(v).toISOString() : null; }
    function relDue(iso, now = new Date()) {
        if (!iso) return 'bez terminu';
        const d = new Date(iso);
        const day = x => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y; };
        const dd = Math.round((day(d) - day(now)) / 86400e3);
        const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (dd === 0) return `dziś ${time}`;
        if (dd === 1) return `jutro ${time}`;
        if (dd === -1) return `wczoraj ${time}`;
        if (dd > 1 && dd < 7) return `${d.toLocaleDateString('pl-PL', { weekday: 'long' })} ${time}`;
        return d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined }) + ` ${time}`;
    }

    // ---------- Toast ----------
    let toastTimer;
    function toast(msg, action, fn) {
        const el = $('#toast');
        el.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button>${esc(action)}</button>` : '');
        el.hidden = false;
        if (action) el.querySelector('button').onclick = () => { el.hidden = true; fn(); };
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.hidden = true; }, action ? 6000 : 3000);
    }

    // ---------- Widoki ----------
    function show(view) {
        $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
        $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));
        window.scrollTo(0, 0);
    }
    $$('.tab').forEach(t => t.addEventListener('click', () => show(t.dataset.view)));
    $$('.chip').forEach(c => c.addEventListener('click', () => {
        filter = c.dataset.filter;
        $$('.chip').forEach(x => x.classList.toggle('active', x === c));
        render();
    }));
    $('#search').addEventListener('input', () => render());

    // ---------- Lista ----------
    async function render() {
        const now = new Date();
        const all = await Store.allTasks();
        const q = $('#search').value.trim().toLowerCase();
        let tasks = all.filter(t => {
            if (filter === 'done') return t.done;
            if (t.done) return false;
            if (filter === 'me') return t.owner === 'me';
            if (filter === 'other') return t.owner === 'other';
            return true;
        });
        if (q) tasks = tasks.filter(t => [t.title, t.who, t.notes, t.quote, t.sourceRef].join(' ').toLowerCase().includes(q));

        const list = $('#list');
        if (!tasks.length) {
            list.innerHTML = filter === 'done'
                ? `<div class="empty"><b>🌱</b>Jeszcze nic nie odhaczone.</div>`
                : `<div class="empty"><b>✨</b>Nic nie wisi. Dodaj coś przyciskiem +, nagraj głosówkę albo przejrzyj czat lub pocztę.</div>`;
            updateNagBanner(all, now);
            return;
        }

        let groups;
        if (filter === 'done') {
            tasks.sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
            groups = [['Zrobione', 'done', tasks]];
        } else {
            const byDue = (a, b) => new Date(a.due) - new Date(b.due);
            const g = { overdue: [], today: [], week: [], later: [], nodate: [] };
            const endToday = new Date(now); endToday.setHours(23, 59, 59, 999);
            for (const t of tasks) {
                if (!t.due) g.nodate.push(t);
                else {
                    const d = new Date(t.due);
                    if (d <= now) g.overdue.push(t);
                    else if (d <= endToday) g.today.push(t);
                    else if (d - now < 7 * 86400e3) g.week.push(t);
                    else g.later.push(t);
                }
            }
            Object.values(g).forEach(a => a.sort(byDue));
            g.nodate.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            groups = [
                ['Po terminie', 'overdue', g.overdue], ['Dziś', 'soon', g.today], ['Najbliższe 7 dni', '', g.week],
                ['Później', '', g.later], ['Bez terminu', '', g.nodate],
            ].filter(x => x[2].length);
        }

        list.innerHTML = groups.map(([name, cls, arr]) =>
            `<div class="group-h ${cls}"><span>${name}</span><span>${arr.length}</span></div>` + arr.map(t => taskHtml(t, now)).join('')
        ).join('');
        updateNagBanner(all, now);
    }

    function taskHtml(t, now) {
        const st = Nag.state(t, now);
        const cls = t.done ? 'done' : st === 'overdue' ? 'overdue' : (st === 'soon' ? 'soon' : '');
        const ownerBadge = t.owner === 'other'
            ? `<span class="badge other">👀 ${esc(t.who || 'ktoś')} obiecał(a)</span>`
            : `<span class="badge me">✋ ja${t.who ? ' → ' + esc(t.who) : ''}</span>`;
        const dueBadge = t.done
            ? `<span class="badge done">✓ ${esc(relDue(t.doneAt, now))}</span>`
            : `<span class="badge ${st === 'overdue' ? 'overdue' : st === 'soon' ? 'soon' : ''}">⏰ ${esc(relDue(t.due, now))}</span>`;
        const src = `<span class="badge" title="${esc(t.sourceRef || '')}">${srcIcon(t.source)} ${esc(t.source)}</span>`;
        const snoozed = !t.done && t.snoozeUntil && new Date(t.snoozeUntil) > now ? `<span class="badge">💤 do ${esc(relDue(t.snoozeUntil, now))}</span>` : '';
        const nags = !t.done && t.nagCount ? `<span class="badge">🔔 ×${t.nagCount}</span>` : '';
        return `<article class="task ${cls}" data-id="${t.id}">
            <button class="tick" data-act="${t.done ? 'undo' : 'done'}" title="${t.done ? 'Przywróć' : 'Zrobione'}" aria-label="${t.done ? 'Przywróć' : 'Oznacz jako zrobione'}">✓</button>
            <div>
                <div class="t-title">${esc(t.title)}</div>
                <div class="t-meta">${ownerBadge}${dueBadge}${src}${snoozed}${nags}</div>
                ${t.notes ? `<div class="quote">${esc(t.notes)}</div>` : ''}
                ${t.quote && t.quote !== t.title ? `<details><summary class="small muted">źródło</summary><div class="quote">${esc(t.quote)}${t.sourceRef ? '\n— ' + esc(t.sourceRef) : ''}</div></details>` : (t.sourceRef ? `<div class="small muted" style="margin-top:4px">${esc(t.sourceRef)}</div>` : '')}
                <div class="t-actions">
                    ${t.done ? '' : `<button class="btn" data-act="snooze60">💤 1 h</button><button class="btn" data-act="snoozeTomorrow">💤 jutro</button>`}
                    <button class="btn" data-act="edit">✏️</button>
                    ${t.due && !t.done ? `<button class="btn" data-act="ics" title="Do kalendarza">📅</button>` : ''}
                    ${t.audioId ? `<button class="btn" data-act="play">▶︎ nagranie</button>` : ''}
                    <button class="btn ghost danger" data-act="del" title="Usuń">🗑</button>
                </div>
            </div>
        </article>`;
    }
    const srcIcon = s => ({ 'whatsapp': '💬', 'e-mail': '✉️', 'głos': '🎙', 'spotkanie': '🗓', 'ręcznie': '✍️' }[s] || '•');

    $('#list').addEventListener('click', async e => {
        const btn = e.target.closest('[data-act]'); if (!btn) return;
        const id = btn.closest('.task').dataset.id;
        const t = await Store.getTask(id); if (!t) return;
        const act = btn.dataset.act;
        if (act === 'done') {
            await Store.markDone(id); closeNotif(id); render();
            toast('Odhaczone. Brawo! 🎉', 'Cofnij', async () => { const x = await Store.getTask(id); x.done = false; x.doneAt = null; await Store.putTask(x); render(); });
        } else if (act === 'undo') {
            t.done = false; t.doneAt = null; t.lastNag = null; await Store.putTask(t); render();
        } else if (act === 'snooze60') {
            await Store.snooze(id, 60); closeNotif(id); render(); toast('Wrócę za godzinę.');
        } else if (act === 'snoozeTomorrow') {
            const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(settings.quietTo, 0, 0, 0);
            t.snoozeUntil = d.toISOString(); await Store.putTask(t); closeNotif(id); render(); toast('Wrócę jutro rano.');
        } else if (act === 'edit') {
            openEdit(t);
        } else if (act === 'ics') {
            download(`pilnuj-${slug(t.title)}.ics`, ics([t]), 'text/calendar');
            setTimeout(() => { if (confirm('Otworzyć też w Kalendarzu Google?')) window.open(gcalLink(t), '_blank'); }, 300);
        } else if (act === 'play') {
            const a = await Store.getAudio(t.audioId);
            if (a) { const url = URL.createObjectURL(a.blob); const au = new Audio(url); au.play(); }
        } else if (act === 'del') {
            await Store.deleteTask(id); closeNotif(id); render();
            toast('Usunięte.', 'Cofnij', async () => { await Store.putTask(t); render(); });
        }
    });

    function updateNagBanner(all, now) {
        const overdue = all.filter(t => !t.done && Nag.state(t, now) === 'overdue');
        const b = $('#nag-banner');
        if (overdue.length) {
            b.hidden = false;
            b.textContent = overdue.length === 1 ? `⚠ 1 sprawa po terminie: ${overdue[0].title.slice(0, 70)}` : `⚠ ${overdue.length} spraw po terminie`;
        } else b.hidden = true;
    }

    async function closeNotif(id) {
        if (!swReg || !swReg.getNotifications) return;
        try { (await swReg.getNotifications({ tag: 'pilnuj-' + id })).forEach(n => n.close()); } catch (e) {}
    }

    // ---------- Edycja / szybkie dodanie ----------
    const dlgEdit = $('#dlg-edit');
    function openEdit(t) {
        editingId = t ? t.id : null;
        $('#edit-title').textContent = t ? 'Edytuj' : 'Nowe przypomnienie';
        $('#e-title').value = t ? t.title : '';
        $$('input[name=e-owner]').forEach(r => { r.checked = r.value === (t ? t.owner : 'me'); });
        $('#e-who').value = t ? (t.who || '') : '';
        $('#e-due').value = t ? toLocalInput(t.due) : '';
        $('#e-notes').value = t ? (t.notes || '') : '';
        const q = $('#e-quote');
        q.hidden = !(t && t.quote); q.textContent = t && t.quote ? `„${t.quote}”${t.sourceRef ? ' — ' + t.sourceRef : ''}` : '';
        dlgEdit.showModal();
        $('#e-title').focus();
    }
    $('#btn-quick').addEventListener('click', () => openEdit(null));
    // Podczas pisania w nowym przypomnieniu: automatycznie wyłap termin i osobę.
    $('#e-title').addEventListener('input', () => {
        if (editingId) return;
        const c = Extract.analyzeSentence($('#e-title').value, { me: settings.myNames, defaultHour: settings.defaultHour });
        const d = Extract.parseDate($('#e-title').value, new Date(), settings.defaultHour);
        if (d && !$('#e-due').dataset.touched) $('#e-due').value = toLocalInput(d.date.toISOString());
        if (c && c.owner === 'other' && !$('#e-who').dataset.touched) {
            $$('input[name=e-owner]').forEach(r => { r.checked = r.value === 'other'; });
            if (c.who) $('#e-who').value = c.who;
        }
    });
    ['#e-due', '#e-who'].forEach(s => $(s).addEventListener('input', e => { e.target.dataset.touched = '1'; }));
    dlgEdit.addEventListener('close', async () => {
        ['#e-due', '#e-who'].forEach(s => delete $(s).dataset.touched);
        if (dlgEdit.returnValue !== 'ok') return;
        const title = $('#e-title').value.trim(); if (!title) return;
        const data = {
            title,
            owner: $('input[name=e-owner]:checked').value,
            who: $('#e-who').value.trim() || null,
            due: fromLocalInput($('#e-due').value),
            notes: $('#e-notes').value.trim(),
        };
        if (editingId) {
            const t = await Store.getTask(editingId);
            const dueChanged = t.due !== data.due;
            Object.assign(t, data);
            if (dueChanged) { t.lastNag = null; t.snoozeUntil = null; }
            await Store.putTask(t);
            toast('Zapisane.');
        } else {
            await Store.putTask(Store.newTask(data));
            show('list');
            toast(data.due ? `Będę pilnować: ${relDue(data.due)}` : 'Będę pilnować (codziennie, bo bez terminu).');
        }
        render(); tick();
    });

    // ---------- Przegląd kandydatów ----------
    const dlgReview = $('#dlg-review');
    async function openReview(cands, meta = {}) {
        const existing = new Set((await Store.allTasks()).map(t => Extract.dedupKey(t)));
        const seen = new Set();
        reviewItems = [];
        for (const c of cands.sort((a, b) => b.score - a.score || (a.sentAt || '').localeCompare(b.sentAt || ''))) {
            const k = Extract.dedupKey(c);
            if (seen.has(k)) continue;
            seen.add(k);
            c.dup = existing.has(k);
            c.checked = !c.dup && c.score >= 4;
            reviewItems.push(c);
        }
        reviewMeta = meta;
        if (!reviewItems.length) { toast('Nie znalazłam obietnic ani terminów. Możesz dodać coś ręcznie przyciskiem +.'); return; }
        $('#review-title').textContent = `Znalazłam ${reviewItems.length} ${plural(reviewItems.length, 'rzecz', 'rzeczy', 'rzeczy')}`;
        $('#review-list').innerHTML = reviewItems.map((c, i) => `
            <div class="cand ${c.checked ? '' : 'off'}" data-i="${i}">
                <input type="checkbox" ${c.checked ? 'checked' : ''} aria-label="Pilnuj tego">
                <div>
                    <textarea class="input" rows="2" data-f="title">${esc(c.title)}</textarea>
                    <div class="two">
                        <select class="input" data-f="owner">
                            <option value="me" ${c.owner === 'me' ? 'selected' : ''}>✋ Ja mam to zrobić</option>
                            <option value="other" ${c.owner === 'other' ? 'selected' : ''}>👀 Ktoś mi obiecał</option>
                        </select>
                        <input class="input" data-f="who" placeholder="kto / komu" value="${esc(c.who || '')}">
                    </div>
                    <input class="input" type="datetime-local" data-f="due" value="${toLocalInput(c.due)}">
                    <div class="src">${srcIcon(c.source)} ${esc(c.sourceRef || c.source || '')}${c.dueText ? ` · termin z: „${esc(c.dueText)}”` : ''}</div>
                    ${c.dup ? '<div class="dup">Już to pilnuję</div>' : ''}
                </div>
            </div>`).join('');
        updateReviewCount();
        dlgReview.showModal();
    }
    function plural(n, one, few, many) { return n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? few : many; }
    function updateReviewCount() {
        const n = $$('#review-list .cand input[type=checkbox]:checked').length;
        $('#btn-review-add').textContent = n ? `Pilnuj ${n}` : 'Nic nie dodawaj';
    }
    $('#review-list').addEventListener('change', e => {
        const card = e.target.closest('.cand'); if (!card) return;
        if (e.target.type === 'checkbox') card.classList.toggle('off', !e.target.checked);
        updateReviewCount();
    });
    $('#review-list').addEventListener('input', e => {
        const card = e.target.closest('.cand');
        if (card && e.target.dataset.f) { const cb = card.querySelector('input[type=checkbox]'); if (!cb.checked) { cb.checked = true; card.classList.remove('off'); updateReviewCount(); } }
    });
    dlgReview.addEventListener('close', async () => {
        if (dlgReview.returnValue !== 'ok') return;
        let n = 0;
        for (const card of $$('#review-list .cand')) {
            if (!card.querySelector('input[type=checkbox]').checked) continue;
            const c = reviewItems[+card.dataset.i];
            const f = k => card.querySelector(`[data-f=${k}]`).value;
            await Store.putTask(Store.newTask({
                title: f('title').trim() || c.title,
                owner: f('owner'),
                who: f('who').trim() || null,
                due: fromLocalInput(f('due')),
                source: c.source || reviewMeta.source || 'ręcznie',
                sourceRef: c.sourceRef || reviewMeta.sourceRef || null,
                quote: c.quote,
                audioId: reviewMeta.audioId || null,
            }));
            n++;
        }
        if (n) { toast(`Pilnuję ${n} ${plural(n, 'rzeczy', 'rzeczy', 'rzeczy')}.`); show('list'); render(); tick(); }
    });

    // ---------- Nagrywanie ----------
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null, recorder = null, chunks = [], recording = false, finalText = '';
    $('#rec-support').textContent = SR
        ? 'Rozpoznawanie mowy: dostępne (polski).'
        : 'Ta przeglądarka nie zamienia mowy na tekst. Nagranie się zapisze, a treść wpisz ręcznie (najlepiej działa Chrome i Safari).';

    async function startRec() {
        finalText = $('#transcript').value ? $('#transcript').value.trim() + ' ' : '';
        chunks = []; currentAudio = null;
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
            recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
            recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
            recorder.onstop = () => {
                stream.getTracks().forEach(t => t.stop());
                const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
                currentAudio = { blob, mime: blob.type };
                const a = $('#rec-audio'); a.src = URL.createObjectURL(blob); a.hidden = false;
            };
            recorder.start();
        } catch (e) {
            toast('Brak dostępu do mikrofonu. Zezwól na mikrofon w ustawieniach przeglądarki.');
            return;
        }
        if (SR) {
            rec = new SR();
            rec.lang = 'pl-PL'; rec.continuous = true; rec.interimResults = true;
            rec.onresult = e => {
                let interim = '';
                for (let i = e.resultIndex; i < e.results.length; i++) {
                    const r = e.results[i];
                    if (r.isFinal) finalText += r[0].transcript.trim() + '. ';
                    else interim += r[0].transcript;
                }
                $('#transcript').value = (finalText + interim).replace(/\.\s*\./g, '.');
            };
            rec.onerror = e => { if (e.error === 'not-allowed') toast('Rozpoznawanie mowy zablokowane.'); };
            rec.onend = () => { if (recording) { try { rec.start(); } catch (e) {} } };
            try { rec.start(); } catch (e) {}
        }
        recording = true;
        $('#btn-rec').classList.add('on');
        $('#rec-status').textContent = 'Nagrywam… dotknij, żeby zakończyć';
    }
    function stopRec() {
        recording = false;
        if (rec) { try { rec.stop(); } catch (e) {} rec = null; }
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        $('#btn-rec').classList.remove('on');
        $('#rec-status').textContent = 'Gotowe. Sprawdź tekst poniżej.';
    }
    $('#btn-rec').addEventListener('click', () => recording ? stopRec() : startRec());

    async function saveCurrentAudio() {
        if (!currentAudio) return null;
        const id = 'a-' + Store.uid();
        await Store.putAudio(id, currentAudio.blob, currentAudio.mime);
        return id;
    }
    $('#btn-rec-extract').addEventListener('click', async () => {
        if (recording) stopRec();
        const text = $('#transcript').value.trim();
        if (!text) return toast('Najpierw nagraj albo wpisz, o czym mam pamiętać.');
        const meeting = $('#rec-meeting').checked;
        const source = meeting ? 'spotkanie' : 'głos';
        const sourceRef = (meeting ? 'Spotkanie' : 'Notatka głosowa') + ', ' + new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' });
        const cands = Importers.extractNotes(text, { me: settings.myNames, source, sourceRef, defaultHour: settings.defaultHour });
        if (!cands.length) {
            if (confirm('Nie widzę tu wyraźnej obietnicy ani terminu. Zapisać całość jako jedno przypomnienie?')) return saveSingle();
            return;
        }
        const audioId = await saveCurrentAudio();
        await openReview(cands, { source, sourceRef, audioId });
        if (dlgReview.open) dlgReview.addEventListener('close', () => { if (dlgReview.returnValue === 'ok') clearVoice(); }, { once: true });
    });
    async function saveSingle() {
        const text = $('#transcript').value.trim();
        if (!text) return toast('Najpierw nagraj albo wpisz, o czym mam pamiętać.');
        const d = Extract.parseDate(text, new Date(), settings.defaultHour);
        const c = Extract.analyzeSentence(text, { me: settings.myNames });
        const audioId = await saveCurrentAudio();
        await Store.putTask(Store.newTask({
            title: text.length > 200 ? text.slice(0, 197) + '…' : text,
            quote: text.length > 200 ? text : null,
            due: d ? d.date.toISOString() : null,
            owner: c ? c.owner : 'me', who: c ? c.who : null,
            source: $('#rec-meeting').checked ? 'spotkanie' : 'głos',
            sourceRef: 'Notatka głosowa, ' + new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }),
            audioId,
        }));
        clearVoice();
        toast(d ? `Zapisane, termin ${relDue(d.date.toISOString())}.` : 'Zapisane. Bez terminu, więc przypomnę codziennie.');
        show('list'); render(); tick();
    }
    $('#btn-rec-single').addEventListener('click', () => { if (recording) stopRec(); saveSingle(); });
    function clearVoice() { $('#transcript').value = ''; currentAudio = null; const a = $('#rec-audio'); a.hidden = true; a.removeAttribute('src'); $('#rec-status').textContent = 'Dotknij, żeby nagrać'; }

    // ---------- Import: WhatsApp ----------
    let waMsgs = null, waChat = null;
    async function loadWhatsApp(file) {
        try {
            const { text, chatName } = await Importers.readWhatsAppFile(file);
            waMsgs = Importers.parseWhatsApp(text); waChat = chatName;
            if (!waMsgs.length) { toast('To nie wygląda na eksport czatu WhatsApp.'); return; }
            const senders = Importers.waSenders(waMsgs);
            const guess = senders.find(s => Extract.isMeName(s.name, settings.myNames));
            $('#wa-senders').innerHTML = senders.slice(0, 12).map((s, i) => `<label><input type="radio" name="wa-me" value="${esc(s.name)}" ${guess ? (guess === s ? 'checked' : '') : ''}> ${esc(s.name)} <span class="muted small">(${s.count} wiad.)</span></label>`).join('')
                + `<label><input type="radio" name="wa-me" value="" ${guess ? '' : ''}> Nie ma mnie tu / nie wiem</label>`;
            $('#wa-step2').hidden = false;
            show('import');
            toast(`Wczytano ${waMsgs.length} wiadomości${chatName ? ' z czatu „' + chatName + '”' : ''}.`);
        } catch (e) { toast(e.message || 'Nie udało się wczytać pliku.'); }
    }
    $('#wa-file').addEventListener('change', e => { if (e.target.files[0]) loadWhatsApp(e.target.files[0]); });
    $('#btn-wa-go').addEventListener('click', async () => {
        if (!waMsgs) return;
        const meSel = $('input[name=wa-me]:checked');
        if (!meSel) return toast('Zaznacz, która osoba to Ty (albo „Nie ma mnie tu”).');
        const me = meSel.value;
        if (me && !Extract.isMeName(me, settings.myNames)) { settings.myNames = [...settings.myNames, me]; await Store.saveSettings(settings); fillSettings(); }
        const cands = Importers.extractWhatsApp(waMsgs, { me: me ? [me, ...settings.myNames] : settings.myNames, chatName: waChat, sinceDays: +$('#wa-since').value, defaultHour: settings.defaultHour });
        // Terminy z przeszłości (sprawy dawno zamknięte) domyślnie odznaczamy.
        const old = Date.now() - 7 * 86400e3;
        cands.forEach(c => { if (c.due && new Date(c.due) < old) c.score -= 3; });
        openReview(cands, { source: 'whatsapp' });
    });

    // ---------- Import: poczta ----------
    $('#btn-mail-go').addEventListener('click', async () => {
        const files = [...$('#mail-file').files];
        const pasted = $('#mail-text').value.trim();
        if (!files.length && !pasted) return toast('Wybierz pliki .eml/.mbox albo wklej treść maila.');
        let mails = [];
        for (const f of files) {
            const raw = await f.text();
            if (/\.mbox$/i.test(f.name) || /^From .+\n/.test(raw.slice(0, 300))) mails.push(...Importers.parseMbox(raw));
            else mails.push(Importers.parseEmail(raw));
        }
        const cands = Importers.extractEmails(mails, { me: settings.myNames, defaultHour: settings.defaultHour });
        if (pasted) {
            const looksRaw = /^(From|Subject|Date):/m.test(pasted.slice(0, 500));
            if (looksRaw) cands.push(...Importers.extractEmails([Importers.parseEmail(pasted)], { me: settings.myNames }));
            else cands.push(...Importers.extractNotes(Importers.stripQuoted(pasted), { me: settings.myNames, source: 'e-mail', sourceRef: 'wklejony mail', defaultHour: settings.defaultHour }));
        }
        const old = Date.now() - 7 * 86400e3;
        cands.forEach(c => { if (c.due && new Date(c.due) < old) c.score -= 3; });
        await openReview(cands, { source: 'e-mail' });
        if (dlgReview.open) dlgReview.addEventListener('close', () => { if (dlgReview.returnValue === 'ok') { $('#mail-text').value = ''; $('#mail-file').value = ''; } }, { once: true });
    });

    // ---------- Import: spotkanie ----------
    $('#btn-meet-go').addEventListener('click', async () => {
        const text = $('#meet-text').value.trim();
        if (!text) return toast('Wklej notatki ze spotkania.');
        const name = $('#meet-name').value.trim();
        const sourceRef = name || 'Spotkanie ' + new Date().toLocaleDateString('pl-PL');
        await openReview(Importers.extractNotes(text, { me: settings.myNames, source: 'spotkanie', sourceRef, defaultHour: settings.defaultHour }), { source: 'spotkanie', sourceRef });
        if (dlgReview.open) dlgReview.addEventListener('close', () => { if (dlgReview.returnValue === 'ok') { $('#meet-text').value = ''; $('#meet-name').value = ''; } }, { once: true });
    });

    // ---------- Udostępnione do apki (Android: Udostępnij → Pilnuj) ----------
    async function handleShared() {
        const shared = await Store.get('shared', null);
        if (!shared) return;
        await Store.set('shared', null);
        history.replaceState(null, '', location.pathname);
        if (shared.file) {
            const f = new File([shared.file], shared.name || 'czat.txt', { type: shared.file.type });
            if (/\.(eml|mbox)$/i.test(f.name) || shared.file.type === 'message/rfc822') {
                const raw = await f.text();
                const mails = /\.mbox$/i.test(f.name) ? Importers.parseMbox(raw) : [Importers.parseEmail(raw)];
                return openReview(Importers.extractEmails(mails, { me: settings.myNames }), { source: 'e-mail' });
            }
            return loadWhatsApp(f);
        }
        const text = [shared.title, shared.text, shared.url].filter(Boolean).join('\n');
        if (text) { $('#mail-text').value = text; show('import'); toast('Wklejone. Kliknij „Przejrzyj pocztę”, albo przenieś tekst gdzie trzeba.'); }
    }

    // ---------- Kalendarz (.ics) ----------
    function icsDate(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
    function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
    function fold(line) { const out = []; while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); } out.push(line); return out.join('\r\n'); }
    function ics(tasks) {
        const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pilnuj//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
        const stamp = icsDate(new Date());
        for (const t of tasks) {
            if (!t.due) continue;
            const { title } = Nag.text(t, new Date(new Date(t.due).getTime() - 1));
            const summary = (t.owner === 'other' ? `👀 ${t.who || 'ktoś'}: ` : '✋ ') + t.title;
            const desc = [title, t.notes, t.quote ? `„${t.quote}”` : '', t.sourceRef, 'Odhacz w Pilnuj, gdy zrobione.'].filter(Boolean).join('\n');
            L.push('BEGIN:VEVENT', `UID:${t.id}@pilnuj`, `DTSTAMP:${stamp}`, `DTSTART:${icsDate(t.due)}`, `DTEND:${icsDate(new Date(new Date(t.due).getTime() + 30 * 60000))}`,
                fold(`SUMMARY:${icsEsc(summary)}`), fold(`DESCRIPTION:${icsEsc(desc)}`));
            // Alarmy przed terminem i ponaglenia po nim (kalendarz nie wie, że zrobione — stąd kilka).
            for (const [trig, txt] of [['-P1D', 'Jutro termin'], ['-PT2H', 'Za 2 h termin'], ['PT0M', 'Termin teraz'], ['PT2H', 'Po terminie, zrobione?'], ['P1D', 'Dzień po terminie, zrobione?'], ['P3D', 'Nadal nieodhaczone?']]) {
                L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsEsc(txt + ': ' + t.title)}`), `TRIGGER;RELATED=START:${trig}`, 'END:VALARM');
            }
            L.push('END:VEVENT');
        }
        L.push('END:VCALENDAR');
        return L.join('\r\n');
    }
    function gcalLink(t) {
        const s = icsDate(t.due), e = icsDate(new Date(new Date(t.due).getTime() + 30 * 60000));
        const p = new URLSearchParams({ action: 'TEMPLATE', text: (t.owner === 'other' ? `👀 ${t.who || 'ktoś'}: ` : '✋ ') + t.title, dates: `${s}/${e}`, details: [t.notes, t.quote, t.sourceRef].filter(Boolean).join('\n') });
        return 'https://calendar.google.com/calendar/render?' + p.toString();
    }
    function slug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, ''); }
    async function download(name, content, type) {
        if (isIOS && type === 'text/calendar') {
            // iPhone: plik .ics otwarty bezpośrednio pokazuje „Dodaj do Kalendarza”.
            try { window.location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(content); return; } catch (e) {}
        }
        if (isIOS) {
            const file = new File([content], name, { type });
            if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
        }
        const url = URL.createObjectURL(new Blob([content], { type }));
        const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
    $('#btn-ics-all').addEventListener('click', async () => {
        const open = (await Store.allTasks()).filter(t => !t.done && t.due);
        if (!open.length) return toast('Nie ma otwartych spraw z terminem.');
        download('pilnuj-wszystko.ics', ics(open), 'text/calendar');
        toast(`Wyeksportowano ${open.length}. Otwórz plik, żeby dodać do kalendarza.`);
    });

    // ---------- Kopia zapasowa / import JSON ----------
    $('#btn-backup').addEventListener('click', async () => {
        const data = { app: 'pilnuj', version: 1, exportedAt: new Date().toISOString(), settings, tasks: await Store.allTasks() };
        download(`pilnuj-kopia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
    });
    $('#restore-file').addEventListener('change', async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
            const data = JSON.parse(await f.text());
            // Dwa formaty: pełna kopia {tasks:[...]} albo lista kandydatów do przejrzenia {candidates:[...]}
            if (Array.isArray(data.candidates)) { await openReview(data.candidates.map(c => Object.assign({ score: 4 }, c)), { source: data.source || 'import' }); }
            else if (Array.isArray(data.tasks)) {
                const have = new Set((await Store.allTasks()).map(t => t.id));
                let n = 0;
                for (const t of data.tasks) { if (!t.id || have.has(t.id)) continue; await Store.putTask(Store.newTask(t)); n++; }
                if (data.settings && confirm('Wczytać też ustawienia z kopii?')) { settings = Object.assign({}, PILNUJ_DEFAULTS, data.settings); await Store.saveSettings(settings); fillSettings(); }
                toast(`Wczytano ${n} spraw.`); render();
            } else toast('Nie rozpoznaję tego pliku.');
        } catch (err) { toast('Plik jest uszkodzony albo to nie JSON.'); }
        e.target.value = '';
    });

    // ---------- Ustawienia ----------
    function fillSettings() {
        $('#set-names').value = settings.myNames.join(', ');
        $('#set-lead').value = settings.leadHours;
        $('#set-before').value = settings.everyBefore;
        $('#set-overdue').value = settings.everyOverdue;
        $('#set-nodate').value = settings.everyNoDate;
        $('#set-qfrom').value = settings.quietFrom;
        $('#set-qto').value = settings.quietTo;
        $('#set-sound').checked = settings.sound;
    }
    $('#btn-save-settings').addEventListener('click', async () => {
        const num = (s, def, min = 0) => { const v = parseInt($(s).value, 10); return isNaN(v) ? def : Math.max(min, v); };
        settings.myNames = $('#set-names').value.split(',').map(s => s.trim()).filter(Boolean);
        settings.leadHours = num('#set-lead', 24);
        settings.everyBefore = num('#set-before', 180, 5);
        settings.everyOverdue = num('#set-overdue', 60, 5);
        settings.everyNoDate = num('#set-nodate', 1440, 30);
        settings.quietFrom = Math.min(23, num('#set-qfrom', 21));
        settings.quietTo = Math.min(23, num('#set-qto', 8));
        settings.sound = $('#set-sound').checked;
        await Store.saveSettings(settings);
        toast('Ustawienia zapisane.');
    });
    $('#btn-test-notif').addEventListener('click', async () => {
        if (!('Notification' in window)) return toast('Ta przeglądarka nie obsługuje powiadomień.');
        if (Notification.permission !== 'granted') await askPermission();
        if (Notification.permission !== 'granted') return toast('Powiadomienia są zablokowane w ustawieniach przeglądarki.');
        swReg.showNotification('Pilnuj: test', { body: 'Tak będę przypominać, dopóki nie odhaczysz.', icon: 'icons/icon-192.png', tag: 'pilnuj-test', actions: [{ action: 'done', title: '✓ Zrobione' }, { action: 'snooze', title: 'Za godzinę' }] });
    });

    // ---------- Powiadomienia i pętla przypominania ----------
    async function askPermission() {
        if (!('Notification' in window)) return;
        try { await Notification.requestPermission(); } catch (e) {}
        updatePermBanner();
        registerPeriodic();
    }
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    function updatePermBanner() {
        // iPhone: powiadomienia działają tylko z ikonki na ekranie początkowym (iOS 16.4+).
        if (isIOS && !isStandalone) {
            $('#ios-banner').hidden = false;
            $('#perm-banner').hidden = true;
            return;
        }
        $('#ios-banner').hidden = true;
        $('#perm-banner').hidden = !('Notification' in window) || Notification.permission === 'granted';
        if ('Notification' in window && Notification.permission === 'denied') {
            $('#perm-banner span').textContent = isIOS
                ? '🔕 Powiadomienia są zablokowane. Włącz je: Ustawienia iPhone’a → Powiadomienia → Pilnuj.'
                : '🔕 Powiadomienia są zablokowane. Włącz je w ustawieniach przeglądarki dla tej strony.';
            $('#btn-perm').hidden = true;
        }
    }
    $('#btn-perm').addEventListener('click', askPermission);

    async function registerPeriodic() {
        try {
            if (swReg && 'periodicSync' in swReg) {
                const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
                if (st.state === 'granted') await swReg.periodicSync.register('pilnuj-nag', { minInterval: 60 * 60 * 1000 });
            }
        } catch (e) { /* niedostępne — zostaje pętla w apce + kalendarz */ }
    }

    let audioCtx;
    function beep() {
        if (!settings.sound) return;
        try {
            audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
            [0, 0.18].forEach(dt => {
                const o = audioCtx.createOscillator(), g = audioCtx.createGain();
                o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
                g.gain.setValueAtTime(0.0001, audioCtx.currentTime + dt);
                g.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + dt + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dt + 0.15);
                o.start(audioCtx.currentTime + dt); o.stop(audioCtx.currentTime + dt + 0.16);
            });
        } catch (e) {}
        if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
    }

    async function tick() {
        const fired = await Nag.run(swReg);
        if (fired.length) {
            if (document.visibilityState === 'visible') {
                beep();
                const t = fired[0];
                const { title } = Nag.text(t);
                toast(`${title}: ${t.title.slice(0, 60)}`, 'Zrobione', async () => { await Store.markDone(t.id); closeNotif(t.id); render(); });
            }
            render();
        }
    }

    // ---------- Start ----------
    async function init() {
        $('#today').textContent = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        settings = await Store.settings();
        fillSettings();
        if ('serviceWorker' in navigator) {
            try { swReg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; swReg = await navigator.serviceWorker.getRegistration() || swReg; } catch (e) { console.warn('SW', e); }
            navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'refresh') render(); });
        }
        updatePermBanner();
        registerPeriodic();
        const params = new URLSearchParams(location.search);
        if (params.has('shared')) await handleShared();
        if (params.get('view')) show(params.get('view'));
        await render();
        if (params.get('task')) {
            const el = document.querySelector(`.task[data-id="${CSS.escape(params.get('task'))}"]`);
            if (el) el.scrollIntoView({ block: 'center' });
        }
        tick();
        setInterval(tick, 30 * 1000);
        setInterval(render, 60 * 1000); // odświeżanie „za 2 h” itp.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); tick(); } });
    }
    init();
})();
