// Uruchom: node talerz/tests/calc.test.js
const C = require('../js/calc.js');
const D = require('../js/data.js');
const assert = require('assert');
let ok = 0, fail = 0;
function t(name, fn) { try { fn(); ok++; } catch (e) { fail++; console.log('✗', name, '\n   ', e.message); } }
const byId = Object.fromEntries(D.FOODS.map(f => [f.id, f]));
const P = { sex: 'K', age: 35, height: 169, weight: 59, goal: 54, activity: 1.375, tempo: 'szybki' };

t('BMR Mifflin (K, 59 kg, 169 cm, 35 l.)', () => assert.strictEqual(Math.round(C.bmr(P)), 1310));
t('TDEE lekka aktywność', () => assert.strictEqual(Math.round(C.tdee(P)), 1802));
t('BMI 59 kg / 169 cm', () => assert.strictEqual(C.bmi(59, 169).toFixed(1), '20.7'));
t('BMI 54 kg / 169 cm', () => assert.strictEqual(C.bmi(54, 169).toFixed(1), '18.9'));
t('cel kcal −25%', () => assert.strictEqual(C.targets(P).kcal, 1350));
t('białko 2 g/kg', () => assert.strictEqual(C.targets(P).protein, 118));
t('makro sumuje się do kcal (±10)', () => { const x = C.targets(P); assert.ok(Math.abs(x.protein * 4 + x.carbs * 4 + x.fat * 9 - x.kcal) <= 10); });
t('nigdy poniżej 1200 kcal', () => { const x = C.targets({ ...P, age: 60, activity: 1.2 }); assert.strictEqual(x.kcal, 1200); assert.ok(x.floored); });
t('4 kg / 30 dni = ~1027 kcal deficytu i NIE jest bezpieczne', () => { const r = C.requiredFor(P, 4, 30); assert.strictEqual(r.deficit, 1027); assert.strictEqual(r.safe, false); assert.ok(r.kcal < 1200); });
t('tempo ~1,75 kg / 30 dni', () => assert.strictEqual(C.targets(P).kgPer30, 1.8));
t('wartości odżywcze: 3 jajka', () => { const n = C.nutrients([{ food: 'jajko', g: 165 }], byId); assert.strictEqual(n.kcal, 236); assert.strictEqual(n.p, 20.8); });
t('jajecznica dostaje A albo B', () => {
  const m = D.MEALS.find(m => m.id === 'jajecznica-awokado');
  const items = m.items.map(([food, g]) => ({ food, g }));
  const n = C.nutrients(items, byId);
  const e = C.evaluate(n, { kcal: 1350, p: 118, c: 25 }, items, byId, 25);
  assert.ok(['A', 'B'].includes(e.grade), e.grade + ' ' + e.score);
});
t('makaron z masłem dostaje D', () => {
  const items = [{ food: 'makaron', g: 250 }, { food: 'maslo', g: 10 }];
  const n = C.nutrients(items, byId);
  const e = C.evaluate(n, { kcal: 1350, p: 118, c: 51 }, items, byId);
  assert.strictEqual(e.grade, 'D');
});
t('przekroczenie limitu obniża ocenę', () => {
  const items = [{ food: 'twarog-poltl', g: 250 }];
  const n = C.nutrients(items, byId);
  const a = C.evaluate(n, { kcal: 1000, p: 100, c: 50 }, items, byId).score;
  const b = C.evaluate(n, { kcal: 100, p: 100, c: 50 }, items, byId).score;
  assert.ok(b < a);
});
t('podpowiedzi mieszczą się w limicie', () => {
  const s = C.suggest(D.MEALS, byId, { kcal: 450, p: 40, c: 20, f: 20, fib: 10 }, { type: 'kolacja', left: 1 }, 3);
  assert.strictEqual(s.length, 3);
  s.forEach(x => assert.ok(x.n.kcal <= 480, x.meal.name + ' ' + x.n.kcal));
});
t('jajka skalowane w całych sztukach', () => { const it = C.scaleItems([['jajko', 165]], 0.75, byId); assert.strictEqual(it[0].g % 55, 0); });
t('wszystkie składniki posiłków istnieją w bazie', () => D.MEALS.forEach(m => m.items.forEach(([id]) => assert.ok(byId[id], m.id + ': ' + id))));
t('kcal produktów zgadza się z makro (±20%, pieczarki wg USDA odstają)', () => D.FOODS.forEach(f => {
  const est = f.p * 4 + f.f * 9 + f.c * 4 + (f.fib || 0) * 2;
  assert.ok(Math.abs(est - f.kcal) / f.kcal < 0.20, `${f.name}: ${f.kcal} vs ${est.toFixed(0)}`);
}));
t('pora dnia', () => { assert.strictEqual(C.slot(new Date(2026, 11, 8, 8, 0)).left, 3); assert.strictEqual(C.slot(new Date(2026, 11, 8, 19, 0)).type, 'kolacja'); });
t('podpowiedzi: maks. ~55 g białka w posiłku', () => {
  const s = C.suggest(D.MEALS, byId, { kcal: 1340, p: 118, c: 50, f: 74, fib: 25 }, { type: 'obiad', left: 2 }, 22);
  s.forEach(x => assert.ok(x.n.p <= 58, x.meal.name + ' ' + x.n.p));
});
t('liczby w ocenie z przecinkiem', () => {
  const items = [{ food: 'makaron', g: 250 }];
  const e = C.evaluate(C.nutrients(items, byId), { kcal: 1000, p: 100, c: 50 }, items, byId);
  assert.ok(e.notes.every(n => !/\d\.\d/.test(n.t)), JSON.stringify(e.notes));
});
t('keto domyślnie: 25 g węgli netto', () => assert.strictEqual(C.targets(P).carbs, 25));
t('keto: tłuszcz dopełnia kalorie', () => assert.strictEqual(C.targets(P).fat, 86));
t('low-carb: ~15% energii', () => assert.strictEqual(C.targets({ ...P, style: 'lowcarb' }).carbs, 51));
t('każdy gotowy posiłek ma ≤ 10 g węgli netto', () => D.MEALS.forEach(m => {
  const n = C.nutrients(m.items.map(([food, g]) => ({ food, g })), byId);
  assert.ok(n.c <= 10, m.id + ': ' + n.c);
}));
t('jajko na twardo ~78 kcal/szt.', () => assert.strictEqual(C.nutrients([{ food: 'jajko-twarde', g: 50 }], byId).kcal, 78));
t('kanapka z bułką wybija z ketozy', () => {
  const items = [{ food: 'chleb-pszenny', g: 60 }, { food: 'gouda', g: 30 }];
  const e = C.evaluate(C.nutrients(items, byId), { kcal: 1000, p: 100, c: 25 }, items, byId, 25);
  assert.ok(['C', 'D'].includes(e.grade)); assert.ok(e.notes.some(n => /ketoz/.test(n.t)));
});
t('podpowiedzi nie przekraczają pozostałych węgli', () => {
  const s = C.suggest(D.MEALS, byId, { kcal: 600, p: 50, c: 6, f: 40, fib: 10 }, { type: 'kolacja', left: 1 }, 3);
  s.forEach(x => assert.ok(x.n.c <= 8, x.meal.name + ' ' + x.n.c));
});
const PS = { ...P, start: '2026-12-08' };
t('postęp: dzień 0, bez tempa przy 1 pomiarze', () => {
  const r = C.progress([{ d: '2026-12-08', kg: 59 }], PS, '2026-12-08');
  assert.strictEqual(r.dayNo, 0); assert.strictEqual(r.ratePerWeek, null); assert.strictEqual(r.status, 'plan');
});
t('postęp: tempo z regresji ~ −0,5 kg/tydz. i prognoza celu', () => {
  const ws = [0, 3, 7, 10, 14].map(i => ({ d: C.addDays('2026-12-08', i), kg: 59 - i * 0.5 / 7 }));
  const r = C.progress(ws, PS, '2026-12-22');
  assert.strictEqual(r.ratePerWeek, -0.5); assert.ok(r.projected > '2027-02-01' && r.projected < '2027-03-31', r.projected);
});
t('postęp: przed planem, gdy waga spada szybciej (woda na start)', () => {
  const r = C.progress([{ d: '2026-12-08', kg: 59 }, { d: '2026-12-15', kg: 57.8 }], PS, '2026-12-15');
  assert.strictEqual(r.status, 'przed'); assert.ok(r.milestones.find(m => m.label === '−1 kg').done);
});
t('postęp: przypomnienie o ważeniu po kilku dniach', () => {
  const r = C.progress([{ d: '2026-12-08', kg: 59 }], PS, '2026-12-13');
  assert.strictEqual(r.daysSinceWeigh, 5);
});
t('postęp: zastój wykryty po 2+ tygodniach bez spadku', () => {
  const ws = [0, 4, 8, 12, 16].map(i => ({ d: C.addDays('2026-12-08', i), kg: 58.5 }));
  assert.ok(C.progress(ws, PS, '2026-12-24').stalled);
});
t('tydzień: średnie i dni w ketozie', () => {
  const days = {};
  days['2026-12-14'] = { entries: [{ items: [{ food: 'jajko', g: 165 }, { food: 'awokado', g: 70 }] }], water: 8 };
  days['2026-12-13'] = { entries: [{ items: [{ food: 'makaron', g: 300 }] }], water: 2 };
  const w = C.weekSummary(days, C.targets(P), byId, '2026-12-15');
  assert.strictEqual(w.days, 2); assert.strictEqual(w.ketoOk, 1); assert.strictEqual(w.waterOk, 1); assert.strictEqual(w.streak, 2);
});
t('kamienie milowe bez dubla przy celu', () => {
  const m = C.progress([{ d: '2026-12-08', kg: 59 }], PS, '2026-12-08').milestones.map(x => x.label);
  assert.deepStrictEqual(m, ['−1 kg', '−2 kg', 'połowa drogi', '−3 kg', '−4 kg', 'cel!']);
});
console.log(`${ok} ok, ${fail} błędów`);
process.exit(fail ? 1 : 0);
