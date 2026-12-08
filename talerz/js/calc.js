/* Talerz — obliczenia: zapotrzebowanie, cele, ocena posiłku, podpowiedzi. Czyste funkcje (testy: node talerz/tests/calc.test.js). */
(function (root) {
    const KCAL_PER_KG = 7700;          // ~kcal w 1 kg tkanki tłuszczowej
    const MIN_KCAL = { K: 1200, M: 1500 }; // dolna granica, poniżej której apka nie schodzi
    const MAX_DEFICIT_PCT = 0.25;      // maksymalnie 25% poniżej zapotrzebowania
    const MAX_MEAL_PROTEIN = 55;       // g białka na jeden posiłek w podpowiedziach

    const ACTIVITY = [
        { v: 1.2, label: 'Siedzący tryb, prawie bez ruchu' },
        { v: 1.375, label: 'Lekka aktywność (spacery, 1–3 treningi/tydz.)' },
        { v: 1.55, label: 'Umiarkowana (3–5 treningów/tydz.)' },
        { v: 1.725, label: 'Duża (6–7 treningów/tydz.)' },
    ];
    // Styl: keto = węgle tylko z warzyw (ok. 25 g netto), żeby wejść w ketozę.
    const STYLE = {
        keto: { label: 'Keto: węgle tylko z warzyw (~25 g/dzień)', carbs: () => 25 },
        lowcarb: { label: 'Mało węgli (~15% energii)', carbs: kcal => Math.max(40, Math.round(kcal * 0.15 / 4)) },
    };
    const TEMPO = {
        spokojny: { pct: 0.15, label: 'Spokojne (−15%)' },
        konkretny: { pct: 0.20, label: 'Konkretne (−20%)' },
        szybki: { pct: MAX_DEFICIT_PCT, label: 'Najszybsze bezpieczne (−25%)' },
    };

    const r0 = x => Math.round(x);
    const r1 = x => Math.round(x * 10) / 10;
    const pl = x => String(x).replace('.', ',');

    // Mifflin–St Jeor
    function bmr(p) { return 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'M' ? 5 : -161); }
    function tdee(p) { return bmr(p) * p.activity; }
    function bmi(weight, height) { return weight / Math.pow(height / 100, 2); }

    function targets(p) {
        const t = tdee(p);
        const floor = MIN_KCAL[p.sex] || 1200;
        const pct = (TEMPO[p.tempo] || TEMPO.szybki).pct;
        let kcal = Math.round(t * (1 - pct) / 10) * 10;
        let floored = false;
        if (kcal < floor) { kcal = floor; floored = true; }
        const deficit = Math.max(0, t - kcal);
        const protein = r0(2.0 * p.weight);                 // 2 g/kg — dieta białkowa, chroni mięśnie na deficycie
        const carbs = (STYLE[p.style] || STYLE.keto).carbs(kcal); // keto domyślnie
        const fat = Math.max(0, r0((kcal - protein * 4 - carbs * 4) / 9));
        const fiber = p.sex === 'M' ? 30 : 25;
        const water = Math.round(35 * p.weight / 250) * 250; // ml
        const toLose = Math.max(0, p.weight - p.goal);
        const kgPer30 = deficit * 30 / KCAL_PER_KG;
        const daysToGoal = deficit > 0 ? Math.ceil(toLose * KCAL_PER_KG / deficit) : null;
        return {
            bmr: r0(bmr(p)), tdee: r0(t), kcal, deficit: r0(deficit), floored,
            protein, fat, carbs, fiber, water,
            kgPer30: r1(kgPer30), kgPerWeek: r1(deficit * 7 / KCAL_PER_KG), daysToGoal,
        };
    }

    // Ile musiałby wynosić deficyt, żeby zrzucić `kg` w `days` dni — i czy to bezpieczne.
    function requiredFor(p, kg, days) {
        const t = tdee(p);
        const deficit = kg * KCAL_PER_KG / days;
        const kcal = t - deficit;
        const floor = MIN_KCAL[p.sex] || 1200;
        return { deficit: r0(deficit), kcal: r0(kcal), safe: kcal >= floor && deficit <= t * MAX_DEFICIT_PCT + 1, floor };
    }

    function nutrients(items, foodsById) {
        const n = { kcal: 0, p: 0, f: 0, c: 0, fib: 0 };
        for (const it of items) {
            const fd = foodsById[it.food || it[0]];
            const g = it.g != null ? it.g : it[1];
            if (!fd || !(g > 0)) continue;
            const k = g / 100;
            n.kcal += fd.kcal * k; n.p += fd.p * k; n.f += fd.f * k; n.c += fd.c * k; n.fib += (fd.fib || 0) * k;
        }
        return { kcal: r0(n.kcal), p: r1(n.p), f: r1(n.f), c: r1(n.c), fib: r1(n.fib) };
    }

    function remaining(t, eaten) {
        return { kcal: t.kcal - eaten.kcal, p: t.protein - eaten.p, f: t.fat - eaten.f, c: t.carbs - eaten.c, fib: t.fiber - eaten.fib };
    }

    // Pora dnia → ile posiłków jeszcze zostało i jaki to posiłek.
    function slot(date) {
        const h = date.getHours() + date.getMinutes() / 60;
        if (h < 10.5) return { type: 'sniadanie', left: 3 };
        if (h < 15) return { type: 'obiad', left: 2 };
        return { type: 'kolacja', left: 1 };
    }

    const GRADES = {
        A: 'Świetny wybór pod Twój plan',
        B: 'Dobry, drobne poprawki',
        C: 'Ujdzie, ale da się lepiej',
        D: 'Nie pod Twój plan',
    };

    // Ocena posiłku. rem = ile zostało w dniu PRZED zjedzeniem tego posiłku.
    function evaluate(n, rem, items, foodsById, carbsDay) {
        carbsDay = carbsDay || 25;
        const mealC = Math.max(8, Math.round(carbsDay / 2.5)); // ile węgli „mieści się” w jednym posiłku
        const notes = [];
        if (!n.kcal) return { score: 0, grade: null, label: 'Dodaj coś do talerza', notes };
        let score = 100;
        const pPct = n.p * 4 / n.kcal;
        const cPct = n.c * 4 / n.kcal;
        const fPct = n.f * 9 / n.kcal;

        if (pPct >= 0.30) notes.push({ ok: true, t: `Białko daje ${r0(pPct * 100)}% energii, tak trzymaj.` });
        else if (pPct >= 0.20) { score -= 15; notes.push({ ok: false, t: `Białko to tylko ${r0(pPct * 100)}% energii (cel: 30%+). Dorzuć skyr, jajko, tofu albo twaróg.` }); }
        else { score -= 35; notes.push({ ok: false, t: `Mało białka: ${r0(pPct * 100)}% energii. To bardziej przekąska tłuszczowa/węglowa niż posiłek pod Twój plan.` }); }

        if (n.kcal >= 250 && n.p < 15) { score -= 10; notes.push({ ok: false, t: `Tylko ${pl(n.p)} g białka na ${n.kcal} kcal. Celuj w 25–35 g na główny posiłek.` }); }

        if (n.c <= mealC) notes.push({ ok: true, t: `Tylko ${pl(n.c)} g węgli: nie wybija z ketozy.` });
        else {
            score -= n.c <= mealC * 1.6 ? 15 : 35;
            const top = topContributor(items, foodsById, 'c');
            notes.push({ ok: false, t: `${pl(n.c)} g węgli, a na posiłek mieści się ok. ${mealC} g (cały dzień: ${carbsDay} g).` + (top ? ` Najwięcej daje: ${top.name.toLowerCase()}, zmniejsz albo zamień na warzywa liściaste.` : '') });
        }
        if (rem.c != null && n.c > Math.max(0, rem.c) + 2) {
            score -= 10;
            notes.push({ ok: false, t: `Po tym posiłku przekroczysz dzienny limit węgli, a to może przerwać ketozę.` });
        }

        if (rem.kcal <= 0) { score -= 40; notes.push({ ok: false, t: `Dzienny limit już wyczerpany. Jeśli jesteś głodna, wybierz warzywa albo skyr.` }); }
        else if (n.kcal > rem.kcal + 30) {
            const over = n.kcal - rem.kcal;
            score -= Math.min(40, over / 8);
            notes.push({ ok: false, t: `Przekracza dzisiejszy limit o ${over} kcal. Zmniejsz porcję do ok. ${Math.max(10, r0(rem.kcal / n.kcal * 100))}%.` });
        } else notes.push({ ok: true, t: `Mieści się w limicie, po nim zostanie ${rem.kcal - n.kcal} kcal.` });

        if (n.fib >= 5) { score += 5; notes.push({ ok: true, t: `${pl(n.fib)} g błonnika: syci i pomaga trawieniu.` }); }
        else if (n.kcal >= 250) notes.push({ ok: null, t: `Mało błonnika (${pl(n.fib)} g). Dorzuć warzywa, siemię albo chia.` });

        if (fPct > 0.70) { score -= 10; notes.push({ ok: false, t: `Prawie sam tłuszcz (${r0(fPct * 100)}% energii). Sycące, ale kaloryczne, dołóż białka.` }); }

        score = Math.max(0, Math.min(100, r0(score)));
        const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
        return { score, grade, label: GRADES[grade], notes, pPct, cPct, fPct };
    }

    function topContributor(items, foodsById, key) {
        let best = null, bestV = 0;
        for (const it of items) {
            const fd = foodsById[it.food || it[0]]; const g = it.g != null ? it.g : it[1];
            if (!fd) continue;
            const v = fd[key] * g / 100;
            if (v > bestV) { bestV = v; best = fd; }
        }
        return bestV > 3 ? best : null;
    }

    function roundGrams(fd, g) {
        if (fd && fd.unit) return Math.max(fd.unit, Math.round(g / fd.unit) * fd.unit);
        return Math.max(5, Math.round(g / 5) * 5);
    }

    function scaleItems(items, s, foodsById) {
        return items.map(([id, g]) => ({ food: id, g: roundGrams(foodsById[id], g * s) }));
    }

    // Podpowiedzi: które posiłki z bazy najlepiej pasują do tego, co zostało w dniu.
    function suggest(meals, foodsById, rem, sl, limit) {
        const left = Math.max(1, sl.left);
        // przy 2+ posiłkach zostawiamy miejsce na przekąskę
        const ideal = Math.max(120, rem.kcal / (left > 1 ? left + 0.5 : left));
        const pNeed = Math.max(10, rem.p / left);
        const cRoom = Math.max(5, rem.c / left);
        const out = [];
        for (const m of meals) {
            const base = nutrients(m.items.map(([food, g]) => ({ food, g })), foodsById);
            if (!base.kcal) continue;
            let s = ideal / base.kcal;
            s = Math.min(1.5, Math.round(s * 4) / 4);
            if (base.p > 0) s = Math.min(s, Math.floor(MAX_MEAL_PROTEIN / base.p * 4) / 4); // bez przesady z białkiem na raz
            s = Math.max(0.5, s);
            const items = scaleItems(m.items, s, foodsById);
            const n = nutrients(items, foodsById);
            const fit = 1 - Math.min(1, Math.abs(n.kcal - ideal) / ideal);
            const cover = Math.min(1, n.p / pNeed);
            const dens = Math.min(1, (n.p * 4 / n.kcal) / 0.35);
            const carb = n.c <= cRoom + 2 ? 1 : Math.max(0, 1 - (n.c - cRoom - 2) / 10);
            let score = 30 * fit + 35 * cover + 20 * dens + 15 * carb;
            if (m.type === sl.type) score += 8; else if (m.type === 'dowolny') score += 4;
            if (rem.kcal < 250 && m.type !== 'przekaska') score -= 15;
            if (n.kcal > rem.kcal + 30) score -= 40;
            if (n.c > Math.max(0, rem.c) + 2) score -= 30; // nie wybijaj z ketozy
            out.push({ meal: m, scale: s, items, n, score: r0(score) });
        }
        out.sort((a, b) => b.score - a.score);
        return out.slice(0, limit || 5);
    }

    // ---------- Postępy ----------
    const DAY = 864e5;
    const dms = ymdStr => new Date(ymdStr + 'T12:00:00').getTime();
    const addDays = (ymdStr, n) => ymd(dms(ymdStr) + n * DAY);

    // Postęp wagi: średnia z 7 dni, tempo z ostatnich 3 tygodni, porównanie z planem, prognoza celu.
    function progress(weights, profile, today) {
        const ws = weights.slice().sort((a, b) => a.d.localeCompare(b.d));
        const startKg = profile.weight, goal = profile.goal;
        const t0 = targets({ ...profile, age: profile.age || 35 });
        const planPerDay = t0.deficit / KCAL_PER_KG;
        const dayNo = Math.max(0, Math.round((dms(today) - dms(profile.start)) / DAY));
        const planAt = d => Math.max(goal, startKg - planPerDay * Math.max(0, (dms(d) - dms(profile.start)) / DAY));
        const last = ws.length ? ws[ws.length - 1] : null;
        const recent = ws.filter(w => w.d > addDays(today, -7) && w.d <= today);
        const avg7 = recent.length ? recent.reduce((a, w) => a + w.kg, 0) / recent.length : (last ? last.kg : startKg);
        // regresja liniowa z ostatnich 21 dni
        const win = ws.filter(w => w.d > addDays(today, -21) && w.d <= today);
        let ratePerWeek = null;
        if (win.length >= 3 && (dms(win[win.length - 1].d) - dms(win[0].d)) / DAY >= 6) {
            const xs = win.map(w => (dms(w.d) - dms(win[0].d)) / DAY), ys = win.map(w => w.kg);
            const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
            let num = 0, den = 0;
            xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) * (x - mx); });
            ratePerWeek = den ? r1(num / den * 7) : null;
        }
        const diff = r1(avg7 - planAt(today));
        const status = Math.abs(diff) <= 0.3 ? 'plan' : diff < 0 ? 'przed' : 'za';
        let projected = null;
        if (ratePerWeek != null && ratePerWeek < -0.05 && avg7 > goal) projected = addDays(today, Math.ceil((avg7 - goal) / (-ratePerWeek) * 7));
        const lost = r1(startKg - avg7);
        const milestones = [];
        for (let k = 1; startKg - k > goal + 0.05; k++) milestones.push({ label: `−${k} kg`, kg: startKg - k });
        milestones.push({ label: 'połowa drogi', kg: startKg - (startKg - goal) / 2 });
        milestones.push({ label: 'cel!', kg: goal });
        milestones.sort((a, b) => b.kg - a.kg);
        milestones.forEach(m => { m.done = avg7 <= m.kg + 0.05; });
        return {
            dayNo, startKg, goal, last, avg7: r1(avg7), lost, ratePerWeek, planRatePerWeek: r1(-planPerDay * 7),
            planToday: r1(planAt(today)), diff, status, projected, planDate: t0.daysToGoal ? addDays(profile.start, t0.daysToGoal) : null,
            daysSinceWeigh: last ? Math.round((dms(today) - dms(last.d)) / DAY) : null,
            toGoal: r1(Math.max(0, avg7 - goal)), pct: Math.max(0, Math.min(100, Math.round((startKg - avg7) / Math.max(0.1, startKg - goal) * 100))),
            milestones, stalled: ratePerWeek != null && win.length >= 5 && (dms(today) - dms(win[0].d)) / DAY >= 14 && ratePerWeek > planPerDay * -7 * 0.4,
        };
    }

    // Podsumowanie ostatnich 7 pełnych dni (bez dzisiaj).
    function weekSummary(days, t, foodsById, today) {
        const out = { days: 0, kcal: 0, p: 0, c: 0, kcalOk: 0, protOk: 0, ketoOk: 0, waterOk: 0, list: [] };
        const glasses = Math.round(t.water / 250);
        for (let i = 7; i >= 1; i--) {
            const d = addDays(today, -i), day = days[d];
            const logged = !!(day && day.entries && day.entries.length);
            const n = logged ? nutrients(day.entries.flatMap(e => e.items), foodsById) : null;
            const w = day ? day.water || 0 : 0;
            if (w >= glasses) out.waterOk++;
            out.list.push({ d, logged, n });
            if (!logged) continue;
            out.days++; out.kcal += n.kcal; out.p += n.p; out.c += n.c;
            if (n.kcal <= t.kcal + 50) out.kcalOk++;
            if (n.p >= t.protein * 0.9) out.protOk++;
            if (n.c <= t.carbs + 3) out.ketoOk++;
        }
        if (out.days) { out.kcal = r0(out.kcal / out.days); out.p = r0(out.p / out.days); out.c = r1(out.c / out.days); }
        // seria dni z zapisanym jedzeniem (wstecz od wczoraj albo dziś)
        let streak = 0;
        for (let i = days[today] && days[today].entries && days[today].entries.length ? 0 : 1; i < 400; i++) {
            const day = days[addDays(today, -i)];
            if (day && day.entries && day.entries.length) streak++; else break;
        }
        out.streak = streak;
        return out;
    }

    function ymd(d) {
        const x = new Date(d);
        return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    }

    const api = { KCAL_PER_KG, MIN_KCAL, MAX_DEFICIT_PCT, ACTIVITY, TEMPO, STYLE, GRADES, bmr, tdee, bmi, targets, requiredFor, nutrients, remaining, slot, evaluate, suggest, scaleItems, roundGrams, ymd, addDays, progress, weekSummary };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TalerzCalc = api;
})(typeof self !== 'undefined' ? self : this);
