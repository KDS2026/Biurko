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

    function ymd(d) {
        const x = new Date(d);
        return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    }

    const api = { KCAL_PER_KG, MIN_KCAL, MAX_DEFICIT_PCT, ACTIVITY, TEMPO, STYLE, GRADES, bmr, tdee, bmi, targets, requiredFor, nutrients, remaining, slot, evaluate, suggest, scaleItems, roundGrams, ymd };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TalerzCalc = api;
})(typeof self !== 'undefined' ? self : this);
