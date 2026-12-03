/*
 * Pilnuj — wyciąganie obietnic i terminów z polskiego tekstu.
 * Działa w przeglądarce (window.Extract) i w Node (module.exports) — do testów.
 */
(function (root) {
    'use strict';

    // Granice słów świadome polskich liter (\b w JS widzi tylko ASCII).
    const B = '(?<![\\p{L}\\d])';
    const E = '(?![\\p{L}])';
    const rx = (src, flags = 'iu') => new RegExp(src, flags);

    // ---------- DATY ----------

    const MONTH_STEMS = [
        ['sty', 0], ['lut', 1], ['mar', 2], ['kwi', 3], ['maj', 4], ['cze', 5],
        ['lip', 6], ['sie', 7], ['wrz', 8], ['paź', 9], ['paz', 9], ['lis', 10], ['gru', 11],
    ];
    const MONTH_WORDS = 'stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|wrzesnia|października|pazdziernika|listopada|grudnia|stycze[nń]|luty|marzec|kwiecie[nń]|maj|czerwiec|lipiec|sierpie[nń]|wrzesie[nń]|październik|pazdziernik|listopad|grudzie[nń]|sty|lut|mar|kwi|cze|lip|sie|wrz|paź|paz|lis|gru';

    const WEEKDAYS = [
        ['poniedział', 1], ['wtor', 2], ['środ', 3], ['srod', 3], ['czwart', 4],
        ['piąt', 5], ['piat', 5], ['sobot', 6], ['niedziel', 0],
    ];
    const WEEKDAY_WORDS = 'poniedziałek|poniedziałku|poniedzialek|poniedzialku|wtorek|wtorku|środę|środy|środa|srode|srody|sroda|czwartek|czwartku|piątek|piątku|piatek|piatku|sobotę|soboty|sobota|sobote|niedzielę|niedzieli|niedziela|niedziele';

    function monthFromWord(w) {
        const l = w.toLowerCase();
        for (const [stem, m] of MONTH_STEMS) if (l.startsWith(stem)) return m;
        return -1;
    }
    function weekdayFromWord(w) {
        const l = w.toLowerCase();
        for (const [stem, d] of WEEKDAYS) if (l.startsWith(stem)) return d;
        return -1;
    }
    function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
    function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

    // Data bez roku, która już minęła (o więcej niż 2 dni) -> przyszły rok.
    function fixYear(y, m, d, ref) {
        if (y != null) {
            if (y < 100) y += 2000;
            return new Date(y, m, d);
        }
        let dt = new Date(ref.getFullYear(), m, d);
        if (dt < addDays(startOfDay(ref), -2)) dt = new Date(ref.getFullYear() + 1, m, d);
        return dt;
    }
    function validDate(dt, m, d) { return dt.getMonth() === m && dt.getDate() === d; }

    /**
     * Szuka pierwszego wyrażenia daty w tekście.
     * Zwraca { date: Date, hasTime: bool, text: 'dopasowany fragment' } albo null.
     */
    function parseDate(text, ref = new Date(), defaultHour = 10) {
        const today = startOfDay(ref);
        const found = []; // {index, length, date}

        const push = (m, date) => { if (date && !isNaN(date)) found.push({ index: m.index, text: m[0], date }); };
        let m;

        // 2026-12-03
        const iso = rx(B + '(\\d{4})-(\\d{1,2})-(\\d{1,2})' + '(?!\\d)', 'giu');
        while ((m = iso.exec(text))) {
            const y = +m[1], mo = +m[2] - 1, d = +m[3];
            const dt = new Date(y, mo, d);
            if (validDate(dt, mo, d)) push(m, dt);
        }

        // 3.12, 03.12.2026, 3/12, 3-12-26
        const num = rx(B + '(\\d{1,2})[./-](\\d{1,2})(?:[./-](\\d{2,4}))?(?![\\d:])', 'giu');
        while ((m = num.exec(text))) {
            // pomijamy godziny w stylu 15.30 poprzedzone "o"/"godz."
            const before = text.slice(Math.max(0, m.index - 6), m.index).toLowerCase();
            if (/(?:^|\s)(o|godz\.?|około|ok\.)\s*$/.test(before) && !m[3]) continue;
            const d = +m[1], mo = +m[2] - 1;
            if (mo < 0 || mo > 11 || d < 1 || d > 31) continue;
            const y = m[3] ? +m[3] : null;
            const dt = fixYear(y, mo, d, ref);
            if (validDate(dt, mo, d)) push(m, dt);
        }

        // 3 grudnia (2026)
        const words = rx(B + '(\\d{1,2})\\s+(' + MONTH_WORDS + ')\\.?' + E + '(?:\\s+(\\d{4}))?', 'giu');
        while ((m = words.exec(text))) {
            const d = +m[1], mo = monthFromWord(m[2]);
            if (mo < 0 || d < 1 || d > 31) continue;
            const dt = fixYear(m[3] ? +m[3] : null, mo, d, ref);
            if (validDate(dt, mo, d)) push(m, dt);
        }

        // dziś / jutro / pojutrze
        const rel = rx(B + '(dzisiaj|dziś|dzis|jutro|jutra|pojutrze)' + E, 'giu');
        while ((m = rel.exec(text))) {
            const w = m[1].toLowerCase();
            const n = w.startsWith('dzi') ? 0 : w.startsWith('jutr') ? 1 : 2;
            push(m, addDays(today, n));
        }

        // za tydzień / za 3 dni / za 2 tygodnie / za miesiąc
        const za = rx(B + 'za\\s+(\\d+|dwa|dwie|trzy|cztery|pięć|piec)?\\s*(dzie[nń]|dni|tydzie[nń]|tygodnie|tygodni|miesiąc|miesiac|miesiące|miesiace|miesięcy)' + E, 'giu');
        const NUMW = { dwa: 2, dwie: 2, trzy: 3, cztery: 4, 'pięć': 5, piec: 5 };
        while ((m = za.exec(text))) {
            const n = m[1] ? (NUMW[m[1].toLowerCase()] || +m[1]) : 1;
            const unit = m[2].toLowerCase();
            let dt;
            if (unit.startsWith('d')) dt = addDays(today, n);
            else if (unit.startsWith('t')) dt = addDays(today, 7 * n);
            else { dt = new Date(today); dt.setMonth(dt.getMonth() + n); }
            push(m, dt);
        }

        // do końca tygodnia / miesiąca / roku
        const end = rx(B + '(?:do\\s+)?końca\\s+(tego\\s+|przyszłego\\s+)?(tygodnia|miesiąca|miesiaca|roku)' + E, 'giu');
        while ((m = end.exec(text))) {
            const next = m[1] && m[1].toLowerCase().startsWith('przy');
            const unit = m[2].toLowerCase();
            let dt;
            if (unit.startsWith('t')) {
                const dow = today.getDay();
                let toFri = (5 - dow + 7) % 7;
                if (dow === 6) toFri = 6; else if (dow === 0) toFri = 5;
                dt = addDays(today, toFri + (next ? 7 : 0));
            } else if (unit.startsWith('m')) {
                dt = new Date(today.getFullYear(), today.getMonth() + 1 + (next ? 1 : 0), 0);
            } else {
                dt = new Date(today.getFullYear() + (next ? 1 : 0), 11, 31);
            }
            push(m, dt);
        }

        // (w/do/na) (przyszły) piątek
        const wd = rx(B + '(?:(?:w|we|do|na|przed|od)\\s+)?(?:(przyszły|przyszłym|przyszła|przyszłą|przyszłej|następny|następnym|następną|następnej)\\s+)?(' + WEEKDAY_WORDS + ')' + E, 'giu');
        while ((m = wd.exec(text))) {
            const target = weekdayFromWord(m[2]);
            if (target < 0) continue;
            const dow = today.getDay();
            let diff = (target - dow + 7) % 7;
            if (diff === 0) diff = 7;
            // "przyszły piątek" = piątek w przyszłym tygodniu (tydzień pon–niedz),
            // więc jeśli ten dzień jeszcze jest w bieżącym tygodniu, dokładamy 7 dni.
            const daysToSunday = (7 - dow) % 7;
            if (m[1] && diff <= daysToSunday) diff += 7;
            push(m, addDays(today, diff));
        }

        if (!found.length) return null;
        found.sort((a, b) => a.index - b.index);
        const hit = found[0];
        const date = new Date(hit.date);

        // Godzina — szukamy w całym tekście, poza dopasowaną datą.
        const rest = text.slice(0, hit.index) + ' '.repeat(hit.text.length) + text.slice(hit.index + hit.text.length);
        const t = parseTime(rest);
        if (t) { date.setHours(t.h, t.m, 0, 0); return { date, hasTime: true, text: hit.text }; }
        date.setHours(defaultHour, 0, 0, 0);
        return { date, hasTime: false, text: hit.text };
    }

    function parseTime(text) {
        let m = rx(B + '(?:o|około|ok\\.|godz\\.?|godzina|godzinie|do|na|przed)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?![\\d./-]*\\d)' + E).exec(text);
        if (!m) m = rx(B + '(\\d{1,2}):(\\d{2})' + '(?!\\d)').exec(text);
        if (m) {
            const h = +m[1], mi = m[2] ? +m[2] : 0;
            if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) return { h, m: mi };
        }
        if (rx(B + 'rano' + E).test(text)) return { h: 9, m: 0 };
        if (rx(B + 'w\\s+południe' + E).test(text)) return { h: 12, m: 0 };
        if (rx(B + 'po\\s+południu' + E).test(text)) return { h: 15, m: 0 };
        if (rx(B + 'wieczorem' + E).test(text)) return { h: 19, m: 0 };
        return null;
    }

    // ---------- OBIETNICE ----------

    const FIRST_PERSON = [
        'zrobię', 'wyślę', 'prześlę', 'przyślę', 'podeślę', 'dam znać', 'dam ci znać', 'dam pani znać', 'dam panu znać', 'dam wam znać',
        'oddzwonię', 'zadzwonię', 'napiszę', 'odpiszę', 'przygotuję', 'sprawdzę', 'dopilnuję', 'przypilnuję', 'załatwię', 'ogarnę',
        'przekażę', 'złożę', 'zapłacę', 'opłacę', 'dostarczę', 'obiecuję', 'obiecałam', 'obiecałem', 'postaram się', 'zajmę się',
        'skontaktuję się', 'umówię', 'zarezerwuję', 'kupię', 'oddam', 'przyniosę', 'podrzucę', 'wrzucę', 'udostępnię', 'potwierdzę',
        'poprawię', 'dokończę', 'uzupełnię', 'zorganizuję', 'podpiszę', 'przeczytam', 'przejrzę', 'odezwę się', 'zgłoszę', 'wystawię',
        'zamówię', 'przyjdę', 'będę pamiętać', 'będę pamiętał', 'biorę to na siebie', 'biorę na siebie', 'wezmę to na siebie',
        'muszę', 'mam wysłać', 'mam zrobić', 'mam przygotować', 'mam oddać', 'mam zadzwonić',
        'zrobimy', 'wyślemy', 'prześlemy', 'przygotujemy', 'damy znać', 'odezwiemy się', 'sprawdzimy', 'dopilnujemy', 'musimy',
    ];
    const SECOND_PERSON = [
        'zrobisz', 'wyślesz', 'prześlesz', 'przyślesz', 'podeślesz', 'dasz znać', 'zadzwonisz', 'oddzwonisz', 'napiszesz', 'odpiszesz',
        'przygotujesz', 'sprawdzisz', 'załatwisz', 'ogarniesz', 'przekażesz', 'złożysz', 'zapłacisz', 'potwierdzisz', 'poprawisz',
        'mogłabyś', 'mógłbyś', 'mogłaby pani', 'mógłby pan', 'czy mogłaby', 'czy mógłby', 'czy możesz', 'czy może pani', 'czy może pan',
        'prosiłabym', 'prosiłbym', 'proszę o', 'proszę przesłać', 'proszę wysłać', 'proszę przygotować', 'proszę o przesłanie',
        'prosimy o', 'uprzejmie proszę', 'czekam na', 'czekamy na', 'pamiętaj', 'pamiętajcie', 'nie zapomnij', 'musisz', 'masz zrobić',
        'masz wysłać', 'przypominam', 'uprzejmie przypominam', 'przypominamy',
    ];
    const THIRD_PERSON_VERBS = [
        'wyśle', 'prześle', 'przyśle', 'podeśle', 'zrobi', 'przygotuje', 'da znać', 'zadzwoni', 'oddzwoni', 'sprawdzi', 'załatwi', 'ogarnie',
        'przekaże', 'dostarczy', 'odpisze', 'napisze', 'potwierdzi', 'złoży', 'zapłaci', 'zorganizuje', 'dopilnuje', 'odezwie się',
        'obiecał', 'obiecała', 'zobowiązał się', 'zobowiązała się', 'ma wysłać', 'ma przygotować', 'ma zrobić', 'ma dać znać',
        'ma zadzwonić', 'ma sprawdzić', 'odpowiada za', 'bierze na siebie', 'weźmie na siebie',
    ];
    const DEADLINE = ['termin', 'deadline', 'do dnia', 'najpóźniej', 'ostateczny termin', 'upływa', 'mija termin', 'do kiedy', 'na kiedy'];
    const MEETING = ['action item', 'todo', 'to do', 'zadanie:', 'ustalenie', 'ustalono', 'ustaliliśmy', 'ustaliłyśmy', 'odpowiedzialn', 'zobowiąza'];

    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    const listRx = list => rx(B + '(' + list.map(esc).join('|') + ')' + E);
    const FIRST_RX = listRx(FIRST_PERSON);
    const SECOND_RX = listRx(SECOND_PERSON);
    const THIRD_RX = rx(B + '(\\p{Lu}\\p{Ll}+)(?:\\s+\\p{Lu}\\p{Ll}+)?\\s*(?:[:\\-–—]\\s*|\\s+)(?:jeszcze\\s+|też\\s+|sama\\s+|sam\\s+)?(' + THIRD_PERSON_VERBS.map(esc).join('|') + ')' + E, 'u');
    const DEADLINE_RX = listRx(DEADLINE);
    const MEETING_RX = listRx(MEETING);
    const NOT_NAMES = new Set(['to', 'ona', 'on', 'ktoś', 'kto', 'czy', 'nikt', 'pani', 'pan', 'co', 'nie', 'też', 'ale', 'i', 'a', 'jak', 'jutro', 'dziś', 'może']);

    function normalizeSpaces(s) { return s.replace(/\s+/g, ' ').trim(); }

    /** Dzieli tekst na zdania, starając się nie ciąć dat (15.12.) ani skrótów (godz.). */
    function splitSentences(text) {
        const out = [];
        for (let line of String(text).split(/\n+/)) {
            line = line.replace(/^\s*(?:[-–—•*·▪►✓☐☑]|\d{1,2}[.)]|\[[ xX]?\])\s+/u, ''); // punktory list
            const parts = line.split(/(?<=[!?…])\s+|(?<=[^\d\s.]{3}\.)\s+(?=\p{Lu})/u);
            for (const p of parts) { const s = normalizeSpaces(p); if (s.length >= 4) out.push(s); }
        }
        return out;
    }

    function isMeName(name, me) {
        if (!name) return false;
        const n = name.toLowerCase().trim();
        return (me || []).some(x => x && (n === x.toLowerCase().trim() || n.includes(x.toLowerCase().trim())));
    }

    /**
     * Analiza jednego zdania.
     * ctx: { sender, senderIsMe, counterpart, me: [aliasy], ref: Date, source }
     * Zwraca kandydata albo null.
     */
    function analyzeSentence(sentence, ctx = {}) {
        const ref = ctx.ref || new Date();
        const s = sentence;
        let kind = null, owner = null, who = null, score = 0;

        const third = THIRD_RX.exec(s);
        const thirdName = third && !NOT_NAMES.has(third[1].toLowerCase()) ? third[1] : null;
        const first = FIRST_RX.exec(s);
        const second = SECOND_RX.exec(s);
        const deadline = DEADLINE_RX.test(s);
        const meeting = MEETING_RX.test(s);
        const date = parseDate(s, ref, ctx.defaultHour);

        const hasSender = ctx.sender != null && ctx.sender !== '';

        if (thirdName) {
            if (isMeName(thirdName, ctx.me)) { kind = 'mine'; owner = 'me'; }
            else { kind = 'theirs'; owner = 'other'; who = thirdName; }
            score += 3;
        } else if (first) {
            if (!hasSender || ctx.senderIsMe) { kind = 'mine'; owner = 'me'; }
            else { kind = 'theirs'; owner = 'other'; who = ctx.sender; }
            score += 3;
        } else if (second) {
            if (ctx.senderIsMe) { kind = 'theirs'; owner = 'other'; who = ctx.counterpart || 'ktoś'; }
            else { kind = 'asked'; owner = 'me'; who = hasSender ? ctx.sender : null; }
            score += 2;
        } else if ((deadline || meeting) && date) {
            kind = 'deadline'; owner = 'me'; score += 1;
        } else if (meeting && !date) {
            kind = 'mine'; owner = 'me'; score += 1;
        }

        if (!kind) return null;
        if (date) score += 2;
        if (deadline) score += 1;
        // Zbyt krótkie wypowiedzi typu "zadzwonię" bez kontekstu mają niski priorytet.
        if (s.length < 15) score -= 1;
        // Pytania bez terminu, które nie są prośbą, odpuszczamy.
        if (/\?\s*$/.test(s) && kind === 'mine' && !date) score -= 1;
        if (score < 2) return null;

        let title = s.length > 160 ? s.slice(0, 157) + '…' : s;
        return {
            title,
            quote: s,
            kind,                 // mine | theirs | asked | deadline
            owner,                // me | other
            who: who ? normalizeSpaces(who) : null,
            due: date ? date.date.toISOString() : null,
            dueText: date ? date.text : null,
            hasTime: date ? date.hasTime : false,
            score,
        };
    }

    /** Analiza dłuższego tekstu (wiadomość, mail, notatka, transkrypcja). */
    function analyzeText(text, ctx = {}) {
        const out = [];
        const sentences = splitSentences(text);
        for (const s of sentences) {
            const c = analyzeSentence(s, ctx);
            if (c) out.push(c);
        }
        // Termin w osobnym zdaniu tuż po obietnicy ("Wyślę umowę. Do piątku.") — dopinamy.
        for (let i = 0; i < out.length; i++) {
            if (!out[i].due) {
                const idx = sentences.indexOf(out[i].quote);
                const next = sentences[idx + 1];
                if (next && next.length < 40) {
                    const d = parseDate(next, ctx.ref || new Date(), ctx.defaultHour);
                    if (d) { out[i].due = d.date.toISOString(); out[i].dueText = d.text; out[i].hasTime = d.hasTime; out[i].title += ' ' + next; out[i].score += 2; }
                }
            }
        }
        return out;
    }

    function dedupKey(t) {
        const norm = String(t.quote || t.title).toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim().slice(0, 120);
        return norm + '|' + (t.due ? t.due.slice(0, 10) : '');
    }

    const api = { parseDate, parseTime, splitSentences, analyzeSentence, analyzeText, dedupKey, isMeName };
    root.Extract = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
