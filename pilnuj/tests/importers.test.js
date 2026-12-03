// Uruchom: node pilnuj/tests/importers.test.js
global.self = global;
require('../js/extract.js');
const I = require('../js/importers.js');
const assert = require('assert');
let ok = 0, fail = 0;
function t(name, fn) { try { fn(); ok++; } catch (e) { fail++; console.log('✗', name, '\n   ', e.message); } }

const android = `03.12.2026, 09:12 - Wiadomości i połączenia są szyfrowane end-to-end.
03.12.2026, 09:15 - Marek Nowak: Cześć! Prześlę ci umowę jutro rano
03.12.2026, 09:16 - KDS: Super, dzięki. Ja zadzwonię do księgowej w poniedziałek
03.12.2026, 09:17 - Marek Nowak: <Pominięto multimedia>
03.12.2026, 09:20 - KDS: Dasz znać do piątku co z salą?
i jeszcze druga linia tej samej wiadomości
03.12.2026, 09:21 - Marek Nowak: Ok 👍`;
const ios = `[03.12.2026, 10:01:02] Ola: Czy możesz wysłać mi raport do 15.12?
[03.12.2026, 10:02:00] KDS: Jasne`;
const en = `12/3/26, 9:15 AM - Marek: I will. Wyślę to 20.12
12/3/26, 1:05 PM - Me: ok`;

t('android: parsowanie', () => { const m = I.parseWhatsApp(android); assert.strictEqual(m.length, 4, JSON.stringify(m)); assert.strictEqual(m[0].sender, 'Marek Nowak'); assert.ok(m[2].text.includes('druga linia')); });
t('ios: parsowanie', () => { const m = I.parseWhatsApp(ios); assert.strictEqual(m.length, 2); assert.strictEqual(m[0].sender, 'Ola'); assert.strictEqual(m[0].date.getDate(), 3); assert.strictEqual(m[0].date.getMonth(), 11); });
t('en: m/d + PM', () => { const m = I.parseWhatsApp(en); assert.strictEqual(m[1].date.getHours(), 13); assert.strictEqual(m[1].date.getMonth(), 11); });
t('nadawcy', () => { const s = I.waSenders(I.parseWhatsApp(android)); assert.deepStrictEqual(s.map(x => x.name).sort(), ['KDS', 'Marek Nowak']); });
t('android: kandydaci', () => {
  const c = I.extractWhatsApp(I.parseWhatsApp(android), { me: ['KDS'] });
  const marek = c.find(x => /umowę/.test(x.title));
  assert.ok(marek); assert.strictEqual(marek.owner, 'other'); assert.strictEqual(marek.who, 'Marek Nowak'); assert.strictEqual(new Date(marek.due).getDate(), 4);
  const mine = c.find(x => /księgowej/.test(x.title)); assert.strictEqual(mine.owner, 'me');
  const asked = c.find(x => /salą/.test(x.title)); assert.strictEqual(asked.owner, 'other'); assert.strictEqual(asked.who, 'Marek Nowak');
  assert.ok(!c.find(x => /Ok/.test(x.title)));
});
t('ios: prośba do mnie', () => { const c = I.extractWhatsApp(I.parseWhatsApp(ios), { me: ['KDS'] }); assert.strictEqual(c[0].owner, 'me'); });

const eml = [
  'From: =?UTF-8?Q?Anna_Wi=C5=9Bniewska?= <anna@example.org>',
  'To: KDS <kds@example.org>',
  'Subject: =?UTF-8?B?UHJvdG9rw7PFgg==?=',
  'Date: Wed, 2 Dec 2026 14:00:00 +0100',
  'Content-Type: multipart/alternative; boundary="XX"',
  '',
  '--XX',
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Dzie=C5=84 dobry,',
  'prze=C5=9Bl=C4=99 poprawiony protok=C3=B3=C5=82 do pi=C4=85tku.',
  'Uprzejmie przypominam o podpisaniu listy do 10.12.',
  '',
  'W dniu 1.12.2026 KDS napisała:',
  '> Wyślę jutro wszystko',
  '--XX',
  'Content-Type: text/html; charset=UTF-8',
  '',
  '<p>html</p>',
  '--XX--',
].join('\r\n');
t('eml: nagłówki', () => { const m = I.parseEmail(eml); assert.strictEqual(m.subject, 'Protokół'); assert.ok(m.from.startsWith('Anna Wiśniewska')); });
t('eml: cytat wycięty', () => { const m = I.parseEmail(eml); assert.ok(!/Wyślę jutro/.test(m.body)); assert.ok(/protokół do piątku/.test(m.body)); });
t('eml: kandydaci', () => {
  const c = I.extractEmails([I.parseEmail(eml)], { me: ['kds@example.org', 'KDS'] });
  const p = c.find(x => /protokół/.test(x.title)); assert.strictEqual(p.owner, 'other'); assert.strictEqual(p.who, 'Anna Wiśniewska'); assert.strictEqual(new Date(p.due).getDate(), 4);
  const r = c.find(x => /podpisaniu/.test(x.title)); assert.strictEqual(r.owner, 'me'); assert.strictEqual(new Date(r.due).getDate(), 10);
});
t('mbox', () => { const all = I.parseMbox('From a@b Thu Dec  3 10:00:00 2026\n' + eml + '\nFrom c@d Thu Dec  3 11:00:00 2026\nFrom: x@y\nSubject: hej\n\nZadzwonię jutro.'); assert.strictEqual(all.length, 2); assert.strictEqual(all[1].subject, 'hej'); });

console.log(`\n${ok} OK, ${fail} błędów`);
process.exit(fail ? 1 : 0);
