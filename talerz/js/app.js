/* Talerz — logika interfejsu. Dane w localStorage, bez serwera. */
(function () {
    const D = window.TalerzData, C = window.TalerzCalc;
    const KEY = 'talerz-v1';
    const $ = s => document.querySelector(s);
    const $$ = s => Array.from(document.querySelectorAll(s));
    const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const fmt = (x, d = 0) => Number(x).toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
    const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
    const todayYmd = () => C.ymd(new Date());
    const DEFAULT_AGE = 35;
    const KEY_API = 'talerz-api-key';
    const inClaude = !!(window.claude && typeof window.claude.use === 'function');

    // ---------- Stan ----------
    function fresh() {
        const t = todayYmd();
        return {
            profile: { sex: 'K', age: null, height: 169, weight: 59, goal: 54, activity: 1.375, tempo: 'szybki', start: t },
            days: {}, weights: [{ d: t, kg: 59 }], custom: [],
        };
    }
    let S;
    try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { S = fresh(); }
    if (!S.profile.style) S.profile.style = 'keto';

    // Zapis: zawsze w tej przeglądarce; w Claude dodatkowo w prywatnej bazie (dokument „core” + jeden na dzień),
    // żeby dane przetrwały i były na każdym urządzeniu.
    const Cloud = { col: null, sent: {}, busy: {}, again: {} };
    function docsOf(st) {
        const o = {};
        const keys = Object.keys(st.days).filter(d => { const v = st.days[d]; return v.entries.length || v.water || Cloud.sent['day-' + d] !== undefined; });
        keys.forEach(d => { o['day-' + d] = JSON.stringify(st.days[d]); });
        o.core = JSON.stringify({ profile: st.profile, weights: st.weights, custom: st.custom, dayKeys: keys });
        return o;
    }
    function cloudWrite(name, json) {
        if (Cloud.busy[name]) { Cloud.again[name] = json; return; }
        Cloud.busy[name] = true;
        Cloud.col.doc(name).set({ json }).then(() => { Cloud.sent[name] = json; }).catch(() => {}).finally(() => {
            Cloud.busy[name] = false;
            const nx = Cloud.again[name]; delete Cloud.again[name];
            if (nx && nx !== Cloud.sent[name]) cloudWrite(name, nx);
        });
    }
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* brak localStorage */ }
        if (!Cloud.col) return;
        for (const [k, j] of Object.entries(docsOf(S))) if (Cloud.sent[k] !== j) cloudWrite(k, j);
    }
    save();

    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    async function connectCloud() {
        if (!inClaude) return;
        try {
            const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
            if (!db || !user) return;
            const uid = await user.id();
            if (!uid) return;
            const col = db.collection('data/users/' + uid);
            const core = await withTimeout(col.doc('core').get(), 10000);
            if (core.exists) {
                const c = JSON.parse(core.data().json);
                const days = {};
                await Promise.all((c.dayKeys || []).map(async d => {
                    const snap = await withTimeout(col.doc('day-' + d).get(), 10000);
                    if (snap.exists) { days[d] = JSON.parse(snap.data().json); Cloud.sent['day-' + d] = snap.data().json; }
                }));
                Cloud.sent.core = core.data().json;
                // dni zapisane tu, zanim baza odpowiedziała, dokładamy
                for (const [d, v] of Object.entries(S.days)) if (!days[d] && (v.entries.length || v.water)) days[d] = v;
                S = { profile: { style: 'keto', ...c.profile }, weights: c.weights || [], custom: c.custom || [], days };
            } else if (core.metadata && core.metadata.fromCache) {
                return; // nie wiemy, co jest zapisane: nie nadpisujemy
            }
            Cloud.col = col;
            save();
            go(current());
        } catch (e) { /* zostajemy przy zapisie w przeglądarce */ }
    }

    let viewDate = todayYmd();
    let plate = { type: C.slot(new Date()).type, items: [], name: null, editId: null };
    let picked = null;

    const foodsById = () => Object.fromEntries(D.FOODS.concat(S.custom).map(f => [f.id, f]));
    const day = d => (S.days[d] = S.days[d] || { entries: [], water: 0 });
    const latestWeight = () => {
        const w = S.weights.slice().sort((a, b) => a.d.localeCompare(b.d));
        return w.length ? w[w.length - 1].kg : S.profile.weight;
    };
    const calcProfile = () => ({ ...S.profile, age: S.profile.age || DEFAULT_AGE, weight: latestWeight() });
    const T = () => C.targets(calcProfile());
    const eatenOn = (d, exceptId) => {
        const all = day(d).entries.filter(e => e.id !== exceptId).flatMap(e => e.items);
        return C.nutrients(all, foodsById());
    };

    // ---------- Nawigacja ----------
    function go(v) {
        if (!S.profile.setupDone) v = 'start';
        else if (v === 'start') v = 'dzis';
        document.body.classList.toggle('onboarding', v === 'start');
        $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + v));
        $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.go === v));
        window.scrollTo(0, 0);
        render(v);
    }
    document.addEventListener('click', e => {
        const b = e.target.closest('[data-go]');
        if (b) go(b.dataset.go);
    });
    const current = () => ($('.view.active') || {}).id.replace('view-', '');

    function toast(msg) {
        const t = $('#toast'); t.textContent = msg; t.hidden = false;
        clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2600);
    }

    function renderHeader() {
        const d = new Date(viewDate + 'T12:00:00');
        const s = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        $('#today').textContent = s + (viewDate === todayYmd() ? ' · dziś' : '');
        $('#day-next').disabled = viewDate >= todayYmd();
    }
    function shiftDay(n) {
        const d = new Date(viewDate + 'T12:00:00'); d.setDate(d.getDate() + n);
        const y = C.ymd(d); if (y > todayYmd()) return;
        viewDate = y; render(current());
    }
    $('#day-prev').onclick = () => shiftDay(-1);
    $('#day-next').onclick = () => shiftDay(1);

    function render(v) {
        renderHeader();
        ({ start: renderStart, dzis: renderDzis, zjedz: renderZjedz, ocen: renderOcen, waga: renderWaga, profil: renderProfil }[v || current()])();
    }

    // ---------- START (dane wpisuje się raz) ----------
    $('#s-activity').innerHTML = C.ACTIVITY.map(a => `<option value="${a.v}">${a.label}</option>`).join('');
    const SF = { age: '#s-age', height: '#s-height', weight: '#s-weight', goal: '#s-goal', activity: '#s-activity', sex: '#s-sex' };
    function startValues() {
        const v = {};
        for (const [k, sel] of Object.entries(SF)) v[k] = k === 'sex' ? $(sel).value : parseFloat(String($(sel).value).replace(',', '.'));
        return v;
    }
    function startPreview() {
        const v = startValues();
        const okAll = v.age >= 16 && v.age <= 99 && v.height >= 120 && v.height <= 230 && v.weight >= 30 && v.weight <= 250 && v.goal >= 30 && v.goal < v.weight;
        $('#s-go').disabled = !okAll;
        if (!okAll) { $('#s-preview').textContent = 'Uzupełnij wszystkie pola (cel musi być niższy niż waga dziś).'; return; }
        const t = C.targets({ ...S.profile, ...v, style: S.profile.style || 'keto', tempo: S.profile.tempo || 'szybki' });
        const when = t.daysToGoal ? new Date(Date.now() + t.daysToGoal * 864e5).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : '–';
        const bmiGoal = C.bmi(v.goal, v.height);
        $('#s-preview').innerHTML = `Twój plan: <b>${fmt(t.kcal)} kcal</b> dziennie, <b>${t.protein} g</b> białka, <b>${t.carbs} g</b> węgli netto, ok. <b>${t.fat} g</b> tłuszczu.
            Cel ${fmt(v.goal, 1)} kg: około <b>${when}</b>.` + (bmiGoal < 18.5 ? '<br>⚠️ Ten cel to niedowaga (BMI poniżej 18,5). Ustal go z lekarzem.' : '');
    }
    Object.values(SF).forEach(sel => { $(sel).oninput = startPreview; $(sel).onchange = startPreview; });
    function renderStart() {
        const p = S.profile;
        $('#s-age').value = p.age || '';
        $('#s-height').value = p.height || '';
        $('#s-weight').value = latestWeight() || '';
        $('#s-goal').value = p.goal || '';
        $('#s-activity').value = p.activity || 1.375;
        $('#s-sex').value = p.sex || 'K';
        startPreview();
    }
    $('#s-go').onclick = () => {
        const v = startValues(), d = todayYmd();
        S.profile = { ...S.profile, ...v, weight: Math.round(v.weight * 10) / 10, style: S.profile.style || 'keto', tempo: S.profile.tempo || 'szybki', start: d, setupDone: true };
        S.weights = S.weights.filter(w => w.d !== d).concat({ d, kg: S.profile.weight }).sort((a, b) => a.d.localeCompare(b.d));
        save(); go('dzis'); toast('Gotowe! Od teraz pilnuję postępów za Ciebie 💪');
    };

    const dateTxt = (y, opt) => new Date(y + 'T12:00:00').toLocaleDateString('pl-PL', opt || { day: 'numeric', month: 'long' });
    const signed = x => (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), 1);
    function progressNow() { return C.progress(S.weights, S.profile, todayYmd()); }
    function weighNudge(pr) {
        if (pr.daysSinceWeigh == null) return '⚖️ Wpisz dzisiejszą wagę.';
        if (pr.daysSinceWeigh >= 3) return `⚖️ Ostatnie ważenie ${pr.daysSinceWeigh} dni temu. Zważ się rano i wpisz wynik.`;
        return '';
    }
    function renderStrip() {
        const pr = progressNow();
        const lab = pr.status === 'przed' ? 'przed planem 💪' : pr.status === 'za' ? 'trochę za planem' : 'zgodnie z planem ✓';
        const nud = weighNudge(pr);
        $('#prog-strip').innerHTML = `<div class="row between"><b>Dzień ${pr.dayNo + 1} planu</b><span class="small muted">${lab}</span></div>
            <div class="mac-top small mt"><span>${fmt(pr.startKg, 1)} kg → <b>${fmt(pr.avg7, 1)} kg</b> → ${fmt(pr.goal, 1)} kg</span><span>${pr.lost > 0 ? '−' + fmt(pr.lost, 1) + ' kg' : ''}</span></div>
            <div class="bar"><i style="width:${pr.pct}%;background:var(--ok)"></i></div>
            ${nud ? `<div class="nudge">${nud}</div>` : ''}`;
    }

    // ---------- DZIŚ ----------
    function bar(label, val, target, color, kind) {
        const pct = target > 0 ? Math.min(100, val / target * 100) : 0;
        const over = kind === 'limit' && val > target * 1.05;
        const hint = kind === 'min' ? (val >= target ? '✓' : `brakuje ${fmt(target - val)} g`) : (val > target ? `ponad o ${fmt(val - target)} g` : `zostało ${fmt(target - val)} g`);
        return `<div class="mac"><div class="mac-top"><span><b>${label}</b> ${fmt(val)} / ${target} g</span><span class="muted small">${hint}</span></div>
            <div class="bar"><i class="${over ? 'over' : ''}" style="width:${pct}%;background:${color}"></i></div></div>`;
    }

    function renderDzis() {
        const t = T(), n = eatenOn(viewDate), left = t.kcal - n.kcal;
        $('#setup-banner').hidden = !!S.profile.age;
        renderStrip();
        const R = 52, L = 2 * Math.PI * R, frac = Math.min(1, n.kcal / t.kcal);
        $('#ring').innerHTML = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--line)" stroke-width="12"/>
            <circle cx="60" cy="60" r="${R}" fill="none" stroke="${left < 0 ? 'var(--danger)' : 'var(--accent)'}" stroke-width="12" stroke-linecap="round"
              stroke-dasharray="${L * frac} ${L}" transform="rotate(-90 60 60)"/>
            <text x="60" y="56" text-anchor="middle" font-size="20" font-weight="700" fill="var(--text)">${fmt(n.kcal)}</text>
            <text x="60" y="74" text-anchor="middle" font-size="11" fill="var(--muted)">z ${fmt(t.kcal)} kcal</text>`;
        $('#kcal-left').textContent = fmt(Math.abs(left));
        $('#kcal-sub').innerHTML = left >= 0 ? 'kcal zostało na dziś' : '<span style="color:var(--danger)">kcal ponad cel</span>';

        $('#macros').innerHTML = bar('Białko', n.p, t.protein, 'var(--p)', 'min') + bar('Tłuszcz', n.f, t.fat, 'var(--f)', 'limit')
            + bar('Węgle netto', n.c, t.carbs, 'var(--c)', 'limit') + bar('Błonnik', n.fib, t.fiber, 'var(--fib)', 'min');

        const glasses = Math.round(t.water / 250), w = day(viewDate).water || 0;
        $('#water-txt').textContent = `${fmt(w * 0.25, 2)} / ${fmt(t.water / 1000, 1)} l`;
        $('#water').innerHTML = Array.from({ length: Math.max(glasses, w) }, (_, i) =>
            `<button data-w="${i}" class="${i < w ? 'full' : ''}" aria-label="Szklanka ${i + 1}">${i < w ? '' : '+'}</button>`).join('');
        $$('#water button').forEach(b => b.onclick = () => {
            const i = +b.dataset.w, dd = day(viewDate);
            dd.water = dd.water === i + 1 ? i : i + 1; save(); renderDzis();
            if (dd.water === glasses) toast('💧 Norma wody zrobiona! Brawo.');
        });

        const entries = day(viewDate).entries, byId = foodsById();
        if (!entries.length) {
            $('#log').innerHTML = `<div class="card empty">Jeszcze nic dziś nie zapisane.<br>Kliknij <b>Co teraz zjeść?</b>, a coś Ci podpowiem.</div>`;
            return;
        }
        let html = '<div class="card">';
        for (const [type, label] of Object.entries(D.MEAL_TYPES)) {
            const es = entries.filter(e => e.type === type);
            if (!es.length) continue;
            html += `<div class="meal-h">${label}</div>`;
            for (const e of es) {
                const m = C.nutrients(e.items, byId);
                html += `<div class="entry" data-id="${e.id}">
                    <div class="grade ${e.grade || ''}">${e.grade || '·'}</div>
                    <div class="e-main"><div class="e-name">${esc(e.name)}</div>
                      <div class="e-sub">${fmt(m.kcal)} kcal · B ${fmt(m.p)} g · T ${fmt(m.f)} g · W ${fmt(m.c)} g</div></div>
                    <button class="btn ghost small" data-edit="${e.id}" aria-label="Edytuj">✎</button>
                    <button class="btn ghost small" data-del="${e.id}" aria-label="Usuń">✕</button></div>`;
            }
        }
        $('#log').innerHTML = html + '</div>';
        $$('#log [data-del]').forEach(b => b.onclick = () => {
            const dd = day(viewDate); dd.entries = dd.entries.filter(e => e.id !== b.dataset.del); save(); renderDzis();
        });
        $$('#log [data-edit]').forEach(b => b.onclick = () => {
            const e = day(viewDate).entries.find(x => x.id === b.dataset.edit);
            plate = { type: e.type, items: e.items.map(x => ({ ...x })), name: e.name, editId: e.id };
            go('ocen');
        });
    }

    // ---------- CO ZJEŚĆ ----------
    function currentSlot() {
        const sl = C.slot(new Date());
        if (viewDate !== todayYmd()) sl.left = 1;
        const v = $('#meals-left').value;
        if (v !== 'auto') sl.left = +v;
        return sl;
    }
    function ingList(items, byId) {
        return items.map(i => `${esc(byId[i.food].name.toLowerCase())} ${i.g} g`).join(', ');
    }
    function takeMeal(meal, items, type) {
        plate = { type, items: items.map(x => ({ ...x })), name: meal.name, editId: null };
        go('ocen');
    }
    function renderZjedz() {
        const t = T(), rem = C.remaining(t, eatenOn(viewDate)), sl = currentSlot(), byId = foodsById();
        $('#rem-summary').innerHTML = `<div class="row between"><b>Zostało na dziś</b><span class="kc">${fmt(Math.max(0, rem.kcal))} kcal</span></div>
            <div class="mrow">białko <b>${fmt(Math.max(0, rem.p))} g</b> · tłuszcz <b>${fmt(Math.max(0, rem.f))} g</b> · węgle <b>${fmt(Math.max(0, rem.c))} g</b></div>`;
        let html = '';
        if (rem.kcal < 100) {
            html += `<div class="card alert">Dzisiejszy limit jest prawie wykorzystany. Jeśli dopada Cię głód: ogórek, rzodkiewki, kapusta kiszona, herbata albo szklanka wody. Jutro nowy talerz 🙂</div>`;
        }
        const sug = C.suggest(D.MEALS, byId, rem, sl, 5);
        sug.forEach((s, i) => {
            html += `<div class="card"><div class="sug-h"><div><div class="sug-name">${i === 0 ? '⭐ ' : ''}${esc(s.meal.name)}</div>
                ${s.scale !== 1 ? `<span class="pill">porcja ×${fmt(s.scale, 2)}</span>` : ''}</div><div class="kc">${fmt(s.n.kcal)} kcal</div></div>
                <div class="sug-ing">${ingList(s.items, byId)}</div>
                <div class="mrow">białko <b>${fmt(s.n.p)} g</b> · tłuszcz <b>${fmt(s.n.f)} g</b> · węgle <b>${fmt(s.n.c)} g</b> · błonnik <b>${fmt(s.n.fib)} g</b></div>
                <div class="row between mt"><span class="small muted">${esc(s.meal.tip || '')}</span>
                <button class="btn small primary" data-take="${i}">Biorę →</button></div></div>`;
        });
        $('#suggestions').innerHTML = html;
        $$('#suggestions [data-take]').forEach(b => b.onclick = () => {
            const s = sug[+b.dataset.take];
            takeMeal(s.meal, s.items, s.meal.type === 'przekaska' ? 'przekaska' : sl.type);
        });

        $('#all-meals').innerHTML = D.MEALS.map((m, i) => {
            const items = m.items.map(([food, g]) => ({ food, g })), n = C.nutrients(items, byId);
            return `<div class="entry"><div class="e-main"><div class="e-name">${esc(m.name)}</div>
                <div class="e-sub">${fmt(n.kcal)} kcal · B ${fmt(n.p)} g · T ${fmt(n.f)} g · W ${fmt(n.c)} g</div></div>
                <button class="btn small" data-all="${i}">Weź</button></div>`;
        }).join('');
        $$('#all-meals [data-all]').forEach(b => b.onclick = () => {
            const m = D.MEALS[+b.dataset.all];
            takeMeal(m, m.items.map(([food, g]) => ({ food, g })), m.type === 'przekaska' ? 'przekaska' : C.slot(new Date()).type);
        });
    }
    $('#meals-left').onchange = renderZjedz;

    // ---------- OCEŃ ----------
    let cat = null;
    function renderCats() {
        const cats = [...new Set(D.FOODS.concat(S.custom).map(f => f.cat))];
        $('#food-cats').innerHTML = cats.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
        $$('#food-cats .chip').forEach(b => b.onclick = () => { cat = cat === b.dataset.cat ? null : b.dataset.cat; $('#food-q').value = ''; renderCats(); renderResults(); });
    }
    function portionTxt(f) {
        const por = f.por && f.por[0];
        if (!por) return `${fmt(f.kcal)} kcal / 100 g`;
        return `${esc(por[0])} (${por[1]} g) = ${fmt(f.kcal * por[1] / 100)} kcal`;
    }
    function renderResults() {
        const q = norm($('#food-q').value.trim());
        const box = $('#food-results');
        if (q && cat) { cat = null; renderCats(); }
        if (!q && !cat) { box.innerHTML = '<div class="muted small" style="padding:6px 2px">Wpisz nazwę albo wybierz grupę, a zobaczysz kalorie produktów.</div>'; return; }
        const all = D.FOODS.concat(S.custom);
        const hits = (cat ? all.filter(f => f.cat === cat) : all.filter(f => norm(f.name).includes(q) || norm(f.cat).includes(q)).slice(0, 15));
        box.innerHTML = hits.length ? hits.map(f => `<button class="res" data-f="${esc(f.id)}"><span>${esc(f.name)}<br><small>${portionTxt(f)}</small></span>
            <small>${fmt(f.kcal)} kcal · B ${fmt(f.p, 1)} · W ${fmt(f.c, 1)}<br>na 100 g${f.c > 10 ? ' · ⚠️ dużo węgli' : ''}</small></button>`).join('')
            : '<div class="muted small" style="padding:8px 2px">Nie mam tego w bazie. Dodaj go w Profilu → „Dodaj własny produkt”.</div>';
        $$('#food-results .res').forEach(b => b.onclick = () => pick(b.dataset.f));
    }
    function pick(id) {
        const f = foodsById()[id]; if (!f) return;
        picked = f;
        $('#food-results').innerHTML = ''; $('#food-q').value = '';
        $('#picked').hidden = false; $('#picked-name').textContent = f.name;
        $('#picked-por').innerHTML = (f.por || []).map(([l, g]) => `<button class="chip" data-g="${g}">${esc(l)} · ${g} g</button>`).join('');
        $$('#picked-por .chip').forEach(c => c.onclick = () => { $('#picked-g').value = c.dataset.g; pickedInfo(); });
        $('#picked-g').value = (f.por && f.por[0]) ? f.por[0][1] : 100;
        pickedInfo();
        $('#picked-g').focus();
    }
    function pickedInfo() {
        if (!picked) return;
        const g = +$('#picked-g').value || 0, n = C.nutrients([{ food: picked.id, g }], foodsById());
        $('#picked-info').textContent = `${g} g = ${fmt(n.kcal)} kcal · białko ${fmt(n.p, 1)} g · tłuszcz ${fmt(n.f, 1)} g · węgle ${fmt(n.c, 1)} g`;
    }
    $('#food-q').oninput = renderResults;
    $('#picked-g').oninput = pickedInfo;
    $('#picked-x').onclick = () => { picked = null; $('#picked').hidden = true; };
    $('#picked-add').onclick = () => {
        const g = Math.round(+$('#picked-g').value);
        if (!picked || !(g > 0)) { toast('Podaj gramy'); return; }
        const ex = plate.items.find(i => i.food === picked.id);
        if (ex) ex.g += g; else plate.items.push({ food: picked.id, g });
        picked = null; $('#picked').hidden = true; renderOcen();
        $('#food-q').focus();
    };
    $('#picked-g').onkeydown = e => { if (e.key === 'Enter') $('#picked-add').click(); };
    $('#meal-type').onchange = () => { plate.type = $('#meal-type').value; };
    $('#plate-clear').onclick = () => { plate = { type: plate.type, items: [], name: null, editId: null }; renderOcen(); };

    // ---------- ZDJĘCIE ----------
    const getKey = () => { try { return localStorage.getItem(KEY_API) || ''; } catch (e) { return ''; } };
    let photo = null; // { items, note, preview }
    async function photoHint() {
        const m = await TalerzPhoto.mode(getKey);
        $('#photo-hint').textContent = m === 'claude' ? 'Claude oszacuje składniki i gramy, a kalorie policzę z bazy. Wynik to przybliżenie (±20–30%).'
            : m === 'api' ? 'Rozpoznawanie przez Twój klucz Claude API. Wynik to przybliżenie (±20–30%).'
            : 'Żeby rozpoznawać zdjęcia, otwórz Talerz w Claude albo dodaj klucz API w Profilu.';
        return m;
    }
    $('#photo-in').onchange = async e => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (!(await photoHint())) { go('profil'); toast('Najpierw połącz rozpoznawanie zdjęć'); return; }
        const lbl = $('#photo-label'), box = $('#photo-result');
        lbl.classList.add('busy');
        box.hidden = false;
        box.innerHTML = '<div class="ph-res"><span class="spin"></span>Patrzę na talerz… (do ok. 30 s)</div>';
        try {
            photo = await TalerzPhoto.analyze(file, D.FOODS.concat(S.custom), foodsById(), getKey);
            renderPhoto();
        } catch (err) {
            const msg = err && err.code === 'not_granted' ? 'Bez zgody na pytanie Claude nie rozpoznam zdjęcia.'
                : err && err.code === 'rate_limited' ? 'Za dużo zdjęć naraz, spróbuj za chwilę.'
                : err && err.status === 401 ? 'Klucz API jest nieprawidłowy. Sprawdź go w Profilu.'
                : (err && err.message) || 'Nie udało się ocenić zdjęcia.';
            box.innerHTML = `<div class="ph-res">⚠️ ${esc(msg)}</div>`;
        } finally { lbl.classList.remove('busy'); }
    };
    function photoNutr(it) {
        if (it.food) return C.nutrients([{ food: it.food, g: it.g }], foodsById());
        const k = it.g / 100, p = it.per100;
        return { kcal: Math.round(p.kcal * k), p: p.p * k, f: p.f * k, c: p.c * k, fib: p.fib * k };
    }
    function renderPhoto() {
        const box = $('#photo-result');
        if (!photo) { box.hidden = true; return; }
        const tot = photo.items.reduce((a, it) => { const n = photoNutr(it); a.kcal += n.kcal; a.p += n.p; a.c += n.c; return a; }, { kcal: 0, p: 0, c: 0 });
        box.innerHTML = `<div class="ph-res"><div class="ph-top"><img src="${photo.preview}" alt="Twoje zdjęcie">
            <div><b>ok. ${fmt(tot.kcal)} kcal</b> · B ${fmt(tot.p)} g · W ${fmt(tot.c)} g<div class="small muted">${esc(photo.note)}</div></div></div>
            ${photo.items.length ? photo.items.map((it, i) => `<div class="pl-item"><span class="nm">${esc(it.name)}${it.food ? '' : ' <span class="conf">spoza bazy</span>'}
                ${it.confidence ? `<span class="conf ${esc(it.confidence)}">pewność: ${esc(it.confidence)}</span>` : ''}<br><span class="muted small">${fmt(photoNutr(it).kcal)} kcal</span></span>
                <input class="input" type="number" inputmode="numeric" min="1" value="${it.g}" data-pi="${i}" aria-label="gramy"><span class="unit">g</span>
                <button class="btn ghost small" data-prm="${i}" aria-label="Usuń">✕</button></div>`).join('') : '<div class="empty">Nie widzę tu jedzenia.</div>'}
            <p class="small muted mt">Popraw gramy, jeśli wiesz lepiej. Tłuszcz do smażenia łatwo przeoczyć, więc dodaj go ręcznie.</p>
            <div class="row gap mt"><button class="btn primary grow" id="ph-add" ${photo.items.length ? '' : 'disabled'}>Dodaj na talerz</button><button class="btn" id="ph-x">Odrzuć</button></div></div>`;
        $$('#photo-result [data-pi]').forEach(inp => inp.onchange = () => { const g = Math.round(+inp.value); if (g > 0) photo.items[+inp.dataset.pi].g = g; renderPhoto(); });
        $$('#photo-result [data-prm]').forEach(b => b.onclick = () => { photo.items.splice(+b.dataset.prm, 1); renderPhoto(); });
        $('#ph-x').onclick = () => { photo = null; renderPhoto(); };
        $('#ph-add').onclick = () => {
            for (const it of photo.items) {
                let id = it.food;
                if (!id) {
                    const same = S.custom.find(f => norm(f.name) === norm(it.name));
                    if (same) id = same.id;
                    else { id = 'c' + Date.now() + Math.floor(Math.random() * 1000); S.custom.push({ id, name: it.name, cat: 'Ze zdjęć', ...it.per100, por: [] }); }
                }
                const ex = plate.items.find(x => x.food === id);
                if (ex) ex.g += it.g; else plate.items.push({ food: id, g: it.g });
            }
            save(); photo = null; renderPhoto(); renderOcen(); toast('Dodane na talerz, sprawdź ocenę poniżej');
        };
    }

    function renderOcen() {
        photoHint(); renderCats(); renderResults();
        const byId = foodsById();
        $('#meal-type').value = plate.type;
        const pl = $('#plate');
        pl.innerHTML = plate.items.length ? plate.items.map((it, i) => {
            const n = C.nutrients([it], byId);
            return `<div class="pl-item"><span class="nm">${esc(byId[it.food] ? byId[it.food].name : it.food)}<br><span class="muted small">${fmt(n.kcal)} kcal · B ${fmt(n.p, 1)} g</span></span>
                <input class="input" type="number" inputmode="numeric" min="1" value="${it.g}" data-i="${i}" aria-label="gramy"><span class="unit">g</span>
                <button class="btn ghost small" data-rm="${i}" aria-label="Usuń">✕</button></div>`;
        }).join('') : '<div class="empty">Talerz jest pusty. Wyszukaj produkt powyżej albo wybierz gotowy posiłek w zakładce <b>Co zjeść</b>.</div>';
        $$('#plate input').forEach(inp => inp.onchange = () => {
            const g = Math.round(+inp.value); if (g > 0) plate.items[+inp.dataset.i].g = g; renderOcen();
        });
        $$('#plate [data-rm]').forEach(b => b.onclick = () => { plate.items.splice(+b.dataset.rm, 1); renderOcen(); });

        const n = C.nutrients(plate.items, byId);
        const rem = C.remaining(T(), eatenOn(viewDate, plate.editId));
        const ev = C.evaluate(n, rem, plate.items, byId, T().carbs);
        const v = $('#verdict');
        if (!plate.items.length) { v.hidden = true; $('#plate-save').disabled = true; return; }
        v.hidden = false; $('#plate-save').disabled = false;
        v.innerHTML = `<div class="verdict-top"><div class="grade lg ${ev.grade}">${ev.grade}</div>
            <div><b>${esc(ev.label)}</b><div class="muted small">ocena ${ev.score}/100 pod dietę białkowo-tłuszczową i Twój limit</div></div></div>
            <div class="sum"><div><b>${fmt(n.kcal)}</b><span>kcal</span></div><div><b>${fmt(n.p)}</b><span>białko g</span></div>
            <div><b>${fmt(n.f)}</b><span>tłuszcz g</span></div><div><b>${fmt(n.c)}</b><span>węgle g</span></div><div><b>${fmt(n.fib)}</b><span>błonnik g</span></div></div>
            <ul class="notes">${ev.notes.map(x => `<li class="${x.ok === true ? 'ok' : x.ok === false ? 'bad' : 'meh'}">${esc(x.t)}</li>`).join('')}</ul>`;
        $('#plate-save').textContent = plate.editId ? 'Zapisz zmiany' : 'Zapisz w dzienniku';
    }
    $('#plate-save').onclick = () => {
        if (!plate.items.length) return;
        const byId = foodsById();
        const n = C.nutrients(plate.items, byId);
        const ev = C.evaluate(n, C.remaining(T(), eatenOn(viewDate, plate.editId)), plate.items, byId, T().carbs);
        const autoName = plate.items.slice(0, 3).map(i => byId[i.food].name).join(', ') + (plate.items.length > 3 ? '…' : '');
        const entry = { id: plate.editId || 'e' + Date.now(), type: plate.type, name: plate.name || autoName, items: plate.items, grade: ev.grade, at: Date.now() };
        const dd = day(viewDate);
        const idx = dd.entries.findIndex(e => e.id === entry.id);
        if (idx >= 0) dd.entries[idx] = entry; else dd.entries.push(entry);
        save();
        plate = { type: C.slot(new Date()).type, items: [], name: null, editId: null };
        toast(ev.grade === 'A' ? 'Zapisane. Piękny talerz! 🥚🥑' : ev.grade === 'D' ? 'Zapisane. Zdarza się, następny będzie lepszy.' : 'Zapisane ✓');
        go('dzis');
    };

    // ---------- WAGA ----------
    $('#w-save').onclick = () => {
        const kg = Math.round(+$('#w-in').value * 10) / 10;
        if (!(kg >= 30 && kg <= 250)) { toast('Podaj wagę w kg'); return; }
        const d = viewDate;
        S.weights = S.weights.filter(w => w.d !== d).concat({ d, kg }).sort((a, b) => a.d.localeCompare(b.d));
        save(); $('#w-in').value = ''; renderWaga();
        const m = progressNow().milestones.filter(x => x.done).pop();
        toast(m && m.label === 'cel!' ? '🎉 CEL OSIĄGNIĘTY! Jestem z Ciebie dumny.' : 'Zapisane. Waga skacze z dnia na dzień, liczy się średnia z 7 dni.');
    };
    function renderProgressCards() {
        const pr = progressNow(), t = T(), wk = C.weekSummary(S.days, t, foodsById(), todayYmd());
        const head = pr.status === 'przed' ? `Jesteś ${fmt(-pr.diff, 1)} kg przed planem` : pr.status === 'za' ? `Jesteś ${fmt(pr.diff, 1)} kg za planem` : 'Idziesz zgodnie z planem';
        let txt = `Dzień ${pr.dayNo + 1}. Średnia z 7 dni: <b>${fmt(pr.avg7, 1)} kg</b> (plan na dziś: ${fmt(pr.planToday, 1)} kg). Do celu: <b>${fmt(pr.toGoal, 1)} kg</b>.`;
        if (pr.ratePerWeek != null) txt += `<br>Tempo z ostatnich tygodni: <b>${signed(pr.ratePerWeek)} kg/tydz.</b> (plan: ${signed(pr.planRatePerWeek)}).`;
        else txt += `<br>Tempo policzę, gdy będą co najmniej 3 ważenia w ciągu tygodnia.`;
        if (pr.projected) txt += `<br>W tym tempie ${fmt(pr.goal, 1)} kg osiągniesz ok. <b>${dateTxt(pr.projected, { day: 'numeric', month: 'long', year: 'numeric' })}</b>.`;
        else if (pr.planDate) txt += `<br>Według planu: ${fmt(pr.goal, 1)} kg ok. ${dateTxt(pr.planDate, { day: 'numeric', month: 'long', year: 'numeric' })}.`;
        if (pr.status === 'przed' && pr.dayNo < 14) txt += `<br><span class="small muted">Na początku keto spada też woda, więc tempo potem zwolni. To normalne.</span>`;
        if (pr.stalled) txt += `<div class="alert">Waga stoi od ponad 2 tygodni. Sprawdź porcje tłuszczu (oliwa, orzechy i sery szybko dodają kcal), czy wszystko jest zapisane, i dorzuć codzienny spacer. Wahania 1–2 kg przez wodę i cykl są normalne.</div>`;
        const nud = weighNudge(pr);
        $('#p-status').innerHTML = `<div class="status-big ${pr.status}">${head}</div><p class="mt">${txt}</p>${nud ? `<div class="alert">${nud}</div>` : ''}`;

        const cell = x => {
            if (!x.logged) return '';
            const okK = x.n.kcal <= t.kcal + 50, okC = x.n.c <= t.carbs + 3;
            return okK && okC ? 'ok' : okK || okC ? 'mid' : 'bad';
        };
        $('#p-week').innerHTML = `<b>Ostatnie 7 dni</b>
            <div class="week">${wk.list.map(x => `<div><i class="${cell(x)}" title="${x.logged ? fmt(x.n.kcal) + ' kcal' : 'brak wpisów'}"></i>${dateTxt(x.d, { weekday: 'short' })}</div>`).join('')}</div>
            <div class="small muted">zielony: limit kcal i keto ✓ · pomarańczowy: jedno z dwóch · czerwony: oba przekroczone · szary: brak wpisów</div>
            ${wk.days ? `<div class="plan-grid mt">
              <div><b>${fmt(wk.kcal)} kcal</b><span>średnio dziennie (cel ${fmt(t.kcal)})</span></div>
              <div><b>${fmt(wk.p)} g</b><span>białko średnio (cel ${t.protein})</span></div>
              <div><b>${wk.ketoOk}/${wk.days}</b><span>dni w limicie węgli (keto)</span></div>
              <div><b>${wk.waterOk}/7</b><span>dni z pełną normą wody</span></div>
            </div>` : '<p class="small muted mt">Zapisuj posiłki, a pokażę, jak idzie tydzień.</p>'}
            ${wk.streak >= 2 ? `<p class="mt">🔥 Seria: <b>${wk.streak} dni</b> z zapisanym jedzeniem.</p>` : ''}`;
        $('#p-miles').innerHTML = `<b>Kamienie milowe</b><ul class="miles">${pr.milestones.map(m => `<li class="${m.done ? 'done' : ''}">${m.done ? '✓ ' : ''}${esc(m.label)} (${fmt(m.kg, 1)})</li>`).join('')}</ul>`;
    }

    function renderWaga() {
        renderProgressCards();
        const p = S.profile, ws = S.weights.slice().sort((a, b) => a.d.localeCompare(b.d));
        const startKg = p.weight, now = ws.length ? ws[ws.length - 1].kg : startKg;
        const t0 = C.targets({ ...p, age: p.age || DEFAULT_AGE });
        const diff = now - startKg;
        $('#w-stats').innerHTML = `<div class="stats"><div><b>${fmt(startKg, 1)}</b><span>start (kg)</span></div>
            <div><b style="color:${diff <= 0 ? 'var(--ok)' : 'var(--danger)'}">${signed(diff)}</b><span>zmiana (kg)</span></div>
            <div><b>${fmt(Math.max(0, now - p.goal), 1)}</b><span>do celu (kg)</span></div></div>`;

        // Wykres
        const DAY = 864e5, s0 = new Date(p.start + 'T12:00:00').getTime();
        const planDays = t0.daysToGoal || 60;
        const lastD = ws.length ? new Date(ws[ws.length - 1].d + 'T12:00:00').getTime() : s0;
        const end = Math.max(s0 + planDays * DAY, lastD + 7 * DAY);
        const kgs = ws.map(w => w.kg).concat([startKg, p.goal]);
        const yMin = Math.floor(Math.min(...kgs) - 0.5), yMax = Math.ceil(Math.max(...kgs) + 0.5);
        const W = 320, H = 180, padL = 30, padB = 18, padT = 6;
        const x = ms => padL + (ms - s0) / (end - s0) * (W - padL - 6);
        const y = kg => padT + (yMax - kg) / (yMax - yMin) * (H - padT - padB);
        let svg = '';
        for (let k = yMin; k <= yMax; k++) {
            if ((yMax - yMin) > 8 && k % 2) continue;
            svg += `<line x1="${padL}" x2="${W}" y1="${y(k)}" y2="${y(k)}" stroke="var(--line)" stroke-width="1"/>
                <text x="${padL - 4}" y="${y(k) + 4}" font-size="10" text-anchor="end" fill="var(--muted)">${k}</text>`;
        }
        svg += `<line x1="${x(s0)}" y1="${y(startKg)}" x2="${x(s0 + planDays * DAY)}" y2="${y(p.goal)}" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4"/>`;
        svg += `<line x1="${padL}" x2="${W}" y1="${y(p.goal)}" y2="${y(p.goal)}" stroke="var(--ok)" stroke-width="1" stroke-dasharray="2 3"/>
            <text x="${W - 4}" y="${y(p.goal) - 4}" font-size="10" text-anchor="end" fill="var(--ok)">cel ${fmt(p.goal, 1)}</text>`;
        if (ws.length) {
            const pts = ws.map(w => `${x(new Date(w.d + 'T12:00:00').getTime())},${y(w.kg)}`);
            svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>`;
            const avg = ws.map(w => { const r = ws.filter(o => o.d <= w.d && o.d > C.addDays(w.d, -7)); return `${x(new Date(w.d + 'T12:00:00').getTime())},${y(r.reduce((a, o) => a + o.kg, 0) / r.length)}`; });
            if (ws.length > 2) svg += `<polyline points="${avg.join(' ')}" fill="none" stroke="var(--ok)" stroke-width="2.5" stroke-linejoin="round" opacity=".9"/>`;
            svg += pts.map(pt => `<circle cx="${pt.split(',')[0]}" cy="${pt.split(',')[1]}" r="3.5" fill="var(--accent)"/>`).join('');
        }
        const lbl = ms => new Date(ms).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
        svg += `<text x="${padL}" y="${H - 4}" font-size="10" fill="var(--muted)">${lbl(s0)}</text>
            <text x="${W - 4}" y="${H - 4}" font-size="10" text-anchor="end" fill="var(--muted)">${lbl(end)}</text>`;
        $('#w-chart').innerHTML = svg;

        $('#w-list').innerHTML = ws.length ? ws.slice().reverse().map((w, i, arr) => {
            const prev = arr[i + 1], dd = prev ? w.kg - prev.kg : null;
            return `<div class="w-row"><span>${new Date(w.d + 'T12:00:00').toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span><b>${fmt(w.kg, 1)} kg</b> ${dd != null ? `<span class="muted small">(${signed(dd)})</span>` : ''}
                <button class="btn ghost small" data-wdel="${w.d}" aria-label="Usuń">✕</button></span></div>`;
        }).join('') : '<div class="empty">Brak pomiarów.</div>';
        $$('#w-list [data-wdel]').forEach(b => b.onclick = () => { S.weights = S.weights.filter(w => w.d !== b.dataset.wdel); save(); renderWaga(); });
    }

    // ---------- PROFIL ----------
    $('#p-activity').innerHTML = C.ACTIVITY.map(a => `<option value="${a.v}">${a.label}</option>`).join('');
    $('#p-tempo').innerHTML = Object.entries(C.TEMPO).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
    $('#p-style').innerHTML = Object.entries(C.STYLE).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
    const PF = { sex: '#p-sex', age: '#p-age', height: '#p-height', weight: '#p-weight', goal: '#p-goal', start: '#p-start', activity: '#p-activity', tempo: '#p-tempo', style: '#p-style' };
    $('#ai-key-save').onclick = () => {
        const k = $('#ai-key').value.trim();
        try { if (k) localStorage.setItem(KEY_API, k); else localStorage.removeItem(KEY_API); } catch (e) { toast('Ta przeglądarka nie pozwala zapisać klucza'); return; }
        $('#ai-key').value = ''; toast(k ? 'Klucz zapisany na tym urządzeniu' : 'Klucz usunięty'); renderProfil();
    };
    async function renderAi() {
        const m = await TalerzPhoto.mode(getKey);
        $('#ai-key-box').hidden = m === 'claude';
        $('#ai-status').textContent = m === 'claude' ? '✅ Działa: Talerz jest otwarty w Claude, zdjęcia ocenia Claude w ramach Twojego konta, bez klucza.'
            : m === 'api' ? '✅ Działa przez Twój klucz API (zapisany tylko tu). Żeby go usunąć, zapisz puste pole.'
            : 'Żeby robić zdjęcia talerza: otwórz Talerz w Claude (najprościej) albo wklej klucz Claude API.';
    }
    Object.entries(PF).forEach(([k, sel]) => $(sel).onchange = () => {
        let v = $(sel).value;
        if (['age', 'height', 'weight', 'goal', 'activity'].includes(k)) { v = v === '' ? null : +v; if (v != null && !(v > 0)) return; }
        S.profile[k] = v; save(); renderProfil();
    });

    function renderProfil() {
        renderAi();
        const p = S.profile;
        Object.entries(PF).forEach(([k, sel]) => { if (document.activeElement !== $(sel)) $(sel).value = p[k] == null ? '' : p[k]; });
        const cp = calcProfile(), t = C.targets(cp);
        const goalDate = t.daysToGoal ? new Date(Date.now() + t.daysToGoal * 864e5).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : '–';
        const bmiNow = C.bmi(cp.weight, p.height), bmiGoal = C.bmi(p.goal, p.height);
        $('#plan').innerHTML = `<b>Twój plan</b>${p.age ? '' : ` <span class="pill">liczę dla wieku ${DEFAULT_AGE} lat, wpisz swój</span>`}
            <div class="plan-grid">
              <div><b>${fmt(t.kcal)} kcal</b><span>cel na dzień</span></div>
              <div><b>${fmt(t.tdee)} kcal</b><span>zapotrzebowanie (TDEE)</span></div>
              <div><b>−${fmt(t.deficit)} kcal</b><span>deficyt dzienny</span></div>
              <div><b>${fmt(t.protein)} g</b><span>białko (2 g/kg)</span></div>
              <div><b>${fmt(t.fat)} g</b><span>tłuszcz</span></div>
              <div><b>${fmt(t.carbs)} g</b><span>węgle netto (bez błonnika)</span></div>
              <div><b>${fmt(t.fiber)} g</b><span>błonnik (minimum)</span></div>
              <div><b>${fmt(t.water / 1000, 1)} l</b><span>woda</span></div>
            </div>
            <p class="mt">Tempo: ok. <b>${fmt(t.kgPerWeek, 1)} kg tłuszczu/tydz.</b>, czyli <b>~${fmt(t.kgPer30, 1)} kg w 30 dni</b>.
            Cel ${fmt(p.goal, 1)} kg: około <b>${goalDate}</b>${t.daysToGoal ? ` (${t.daysToGoal} dni)` : ''}.</p>
            <p class="small muted mt">Na keto przez pierwsze 1–2 tygodnie waga zwykle spada dodatkowo o ok. 1–2 kg. To głównie woda (glikogen), nie tłuszcz, więc nie martw się, kiedy potem tempo zwolni.</p>
            <p class="small muted">BMI teraz: ${fmt(bmiNow, 1)} · BMI przy celu: ${fmt(bmiGoal, 1)}</p>
            ${bmiGoal < 18.5 ? `<div class="alert">⚠️ Cel daje BMI poniżej 18,5, czyli niedowagę. Taki cel ustal z lekarzem.</div>`
              : bmiGoal < 19.5 ? `<div class="alert">Cel ${fmt(p.goal, 1)} kg to BMI ${fmt(bmiGoal, 1)}: w normie, ale blisko dolnej granicy (18,5). Niżej już nie schodź bez konsultacji.</div>` : ''}
            ${t.floored ? `<div class="alert">Cel ustawiony na dolnej granicy ${C.MIN_KCAL[p.sex]} kcal. Mniej apka nie podpowie.</div>` : ''}`;

        const r = C.requiredFor(cp, 4, 30);
        const water1 = fmt(t.kgPer30 + 1, 1), water2 = fmt(t.kgPer30 + 2, 1);
        $('#honest').className = 'card honest';
        $('#honest').innerHTML = `<b>A co z 4 kg w miesiąc?</b>
            <p class="mt">Żeby spalić 4 kg tłuszczu w 30 dni, potrzeba deficytu ok. <b>${fmt(r.deficit)} kcal dziennie</b>, czyli jedzenia na poziomie ok. <b>${fmt(Math.max(0, r.kcal))} kcal</b>.</p>
            ${r.safe ? `<p class="mt">Przy Twoich parametrach to mieści się w bezpiecznym zakresie.</p>`
              : `<p class="mt">To poniżej bezpiecznego minimum (${fmt(r.floor)} kcal i maks. 25% deficytu). Grozi utratą mięśni, spowolnieniem metabolizmu, brakami witamin, wypadaniem włosów, zaburzeniami cyklu i efektem jo-jo. Dlatego apka tego nie ustawi.</p>
                 <p class="mt">Zamiast tego: najszybsze bezpieczne tempo, czyli ok. <b>${fmt(t.kgPer30, 1)} kg tłuszczu</b> w 30 dni. Razem z wodą na start waga może pokazać ok. <b>${water1}–${water2} kg mniej</b> po pierwszym miesiącu. Ruch (spacery, siłownia) przyspieszy to uczciwie: podnieś wtedy poziom aktywności.</p>`}`;

        $('#c-list').innerHTML = S.custom.length ? '<div class="meal-h mt">Twoje produkty</div>' + S.custom.map(f => `<div class="entry"><div class="e-main"><div class="e-name">${esc(f.name)}</div>
            <div class="e-sub">${fmt(f.kcal)} kcal · B ${fmt(f.p, 1)} · T ${fmt(f.f, 1)} · W ${fmt(f.c, 1)} / 100 g</div></div>
            <button class="btn ghost small" data-cdel="${esc(f.id)}" aria-label="Usuń">✕</button></div>`).join('') : '';
        $$('#c-list [data-cdel]').forEach(b => b.onclick = () => {
            const used = Object.values(S.days).some(d => d.entries.some(e => e.items.some(i => i.food === b.dataset.cdel)));
            if (used) { toast('Ten produkt jest w dzienniku, nie usunę go.'); return; }
            S.custom = S.custom.filter(f => f.id !== b.dataset.cdel); save(); renderProfil();
        });
    }
    $('#c-save').onclick = () => {
        const v = id => parseFloat(String($(id).value).replace(',', '.'));
        const name = $('#c-name').value.trim();
        const f = { id: 'c' + Date.now(), name, cat: 'Moje produkty', kcal: v('#c-kcal'), p: v('#c-p') || 0, f: v('#c-f') || 0, c: v('#c-c') || 0, fib: v('#c-fib') || 0, por: [] };
        if (!name || !(f.kcal >= 0)) { toast('Podaj nazwę i kcal na 100 g'); return; }
        const por = v('#c-por'); if (por > 0) f.por = [['porcja', Math.round(por)]];
        S.custom.push(f); save();
        ['#c-name', '#c-kcal', '#c-p', '#c-f', '#c-c', '#c-fib', '#c-por'].forEach(id => { $(id).value = ''; });
        toast('Dodane: ' + name); renderProfil();
    };
    $('#export').onclick = async () => {
        const json = JSON.stringify(S, null, 2);
        if (inClaude) {
            try { await navigator.clipboard.writeText(json); toast('Skopiowane: wklej do notatki albo maila'); } catch (e) { toast('Nie udało się skopiować'); }
            return;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = `talerz-${todayYmd()}.json`; a.click();
    };
    let resetArmed = 0;
    $('#reset').onclick = () => {
        if (Date.now() - resetArmed > 5000) { resetArmed = Date.now(); $('#reset').textContent = 'Na pewno? Kliknij jeszcze raz'; setTimeout(() => { $('#reset').textContent = 'Wyczyść wszystko'; }, 5000); return; }
        resetArmed = 0; $('#reset').textContent = 'Wyczyść wszystko';
        S = fresh(); save(); viewDate = todayYmd(); go('dzis'); toast('Wyczyszczone');
    };

    // ---------- Start ----------
    const params = new URLSearchParams(location.search);
    go(params.get('view') || 'dzis');
    connectCloud();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
