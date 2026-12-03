// Uruchom: node pilnuj/tests/extract.test.js
const X = require('../js/extract.js');
const assert = require('assert');
const ref = new Date(2026, 11, 3, 11, 43); // czwartek 3.12.2026
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const hm = d => { const x = new Date(d); return `${String(x.getHours()).padStart(2,'0')}:${String(x.getMinutes()).padStart(2,'0')}`; };
let ok = 0, fail = 0;
function t(name, fn) { try { fn(); ok++; } catch (e) { fail++; console.log('✗', name, '\n   ', e.message); } }
const pd = s => X.parseDate(s, ref);

t('jutro', () => assert.strictEqual(ymd(pd('wyślę jutro').date), '2026-12-04'));
t('pojutrze', () => assert.strictEqual(ymd(pd('pojutrze').date), '2026-12-05'));
t('dziś o 15', () => { const r = pd('dziś o 15'); assert.strictEqual(ymd(r.date), '2026-12-03'); assert.strictEqual(hm(r.date), '15:00'); });
t('do piątku', () => assert.strictEqual(ymd(pd('do piątku').date), '2026-12-04'));
t('w czwartek (dziś czw) -> za tydzień', () => assert.strictEqual(ymd(pd('w czwartek').date), '2026-12-10'));
t('w poniedziałek', () => assert.strictEqual(ymd(pd('w poniedziałek').date), '2026-12-07'));
t('w środę', () => assert.strictEqual(ymd(pd('spotkajmy się w środę').date), '2026-12-09'));
t('w przyszły piątek', () => assert.strictEqual(ymd(pd('w przyszły piątek').date), '2026-12-11'));
t('w przyszły wtorek', () => assert.strictEqual(ymd(pd('w przyszły wtorek').date), '2026-12-08'));
t('15.12', () => assert.strictEqual(ymd(pd('do 15.12 proszę').date), '2026-12-15'));
t('15.12.2026 godz. 9:30', () => { const r = pd('termin 15.12.2026 godz. 9:30'); assert.strictEqual(ymd(r.date), '2026-12-15'); assert.strictEqual(hm(r.date), '09:30'); });
t('10 stycznia -> 2027', () => assert.strictEqual(ymd(pd('do 10 stycznia').date), '2027-01-10'));
t('20 grudnia', () => assert.strictEqual(ymd(pd('20 grudnia').date), '2026-12-20'));
t('2026-12-24', () => assert.strictEqual(ymd(pd('2026-12-24').date), '2026-12-24'));
t('za tydzień', () => assert.strictEqual(ymd(pd('za tydzień').date), '2026-12-10'));
t('za 3 dni', () => assert.strictEqual(ymd(pd('za 3 dni').date), '2026-12-06'));
t('za dwa tygodnie', () => assert.strictEqual(ymd(pd('za dwa tygodnie').date), '2026-12-17'));
t('do końca tygodnia', () => assert.strictEqual(ymd(pd('do końca tygodnia').date), '2026-12-04'));
t('do końca miesiąca', () => assert.strictEqual(ymd(pd('do końca miesiąca').date), '2026-12-31'));
t('jutro rano', () => assert.strictEqual(hm(pd('jutro rano').date), '09:00'));
t('brak daty', () => assert.strictEqual(pd('nic tu nie ma'), null));
t('o 15.30 to godzina, nie data', () => { const r = pd('jutro o 15.30'); assert.strictEqual(ymd(r.date), '2026-12-04'); assert.strictEqual(hm(r.date), '15:30'); });
t('domyślna godzina 10', () => assert.strictEqual(hm(pd('jutro').date), '10:00'));

const a = (s, ctx) => X.analyzeSentence(s, Object.assign({ ref }, ctx));
t('moja obietnica (głos)', () => { const r = a('Wyślę Ani umowę do piątku'); assert.strictEqual(r.owner, 'me'); assert.strictEqual(r.kind, 'mine'); assert.strictEqual(ymd(r.due), '2026-12-04'); });
t('obietnica kogoś (WhatsApp)', () => { const r = a('Prześlę ci to jutro', { sender: 'Marek', senderIsMe: false }); assert.strictEqual(r.owner, 'other'); assert.strictEqual(r.who, 'Marek'); });
t('moja obietnica (WhatsApp, ja piszę)', () => { const r = a('Zadzwonię w poniedziałek', { sender: 'KDS', senderIsMe: true }); assert.strictEqual(r.owner, 'me'); });
t('prośba do mnie', () => { const r = a('Czy możesz wysłać mi raport do 15.12?', { sender: 'Ola', senderIsMe: false }); assert.strictEqual(r.owner, 'me'); assert.strictEqual(r.kind, 'asked'); });
t('moja prośba do kogoś', () => { const r = a('Dasz znać do jutra?', { sender: 'ja', senderIsMe: true, counterpart: 'Tomek' }); assert.strictEqual(r.owner, 'other'); assert.strictEqual(r.who, 'Tomek'); });
t('spotkanie: Ania wyśle', () => { const r = a('Ania wyśle protokół do środy'); assert.strictEqual(r.owner, 'other'); assert.strictEqual(r.who, 'Ania'); assert.strictEqual(ymd(r.due), '2026-12-09'); });
t('spotkanie: Jan Nowak ma przygotować', () => { const r = a('Jan Nowak ma przygotować budżet na 20 grudnia'); assert.strictEqual(r.who, 'Jan'); });
t('termin bez obietnicy', () => { const r = a('Termin złożenia wniosku upływa 31.12.2026'); assert.strictEqual(r.kind, 'deadline'); });
t('zwykła wiadomość -> brak', () => assert.strictEqual(a('Fajnie było wczoraj, dzięki!', { sender: 'Ola' }), null));
t('pamiętaj o', () => { const r = a('Pamiętaj o opłaceniu faktury jutro'); assert.strictEqual(r.owner, 'me'); });
t('przypominam (mail)', () => { const r = a('Uprzejmie przypominam o terminie 10 grudnia', { sender: 'Biuro', senderIsMe: false }); assert.strictEqual(r.owner, 'me'); });

t('analyzeText: termin w następnym zdaniu', () => { const r = X.analyzeText('Wyślę ci poprawki. Do poniedziałku.', { ref }); assert.strictEqual(r.length, 1); assert.strictEqual(ymd(r[0].due), '2026-12-07'); });
t('analyzeText: wiele zdań', () => { const r = X.analyzeText('Ustaliliśmy kilka rzeczy.\nAnia wyśle notatkę jutro.\nJa sprawdzę umowę do 10.12.\nTomek zadzwoni do klienta.', { ref }); assert.strictEqual(r.length >= 3, true, JSON.stringify(r.map(x=>x.title))); });
t('split nie tnie dat', () => { const s = X.splitSentences('Do 15.12. wyślę raport. Potem odpocznę.'); assert.strictEqual(s[0], 'Do 15.12. wyślę raport.'); });

t('punktory usunięte', () => { const s = X.splitSentences('- Piotr przygotuje budżet\n• Ja wyślę\n2. Ania zadzwoni\n[ ] Kupię'); assert.deepStrictEqual(s, ['Piotr przygotuje budżet', 'Ja wyślę', 'Ania zadzwoni', 'Kupię']); });
t('ujemna liczba nie jest punktorem', () => { assert.strictEqual(X.splitSentences('-5 stopni jutro')[0], '-5 stopni jutro'); });

console.log(`\n${ok} OK, ${fail} błędów`);
process.exit(fail ? 1 : 0);
