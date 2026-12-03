/* Pilnuj — importery: WhatsApp (eksport czatu), e-mail (.eml/.mbox), notatki. */
(function (root) {
    'use strict';
    const X = root.Extract;

    // ---------- WhatsApp ----------
    // Android PL:  03.12.2026, 11:43 - Jan Kowalski: treść
    // Android EN:  12/3/26, 11:43 AM - Jan Kowalski: treść
    // iPhone:      [03.12.2026, 11:43:15] Jan Kowalski: treść
    const WA_LINE = /^[‎‏]?\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:[-–]\s*)?([^:]{1,60}?):\s([\s\S]*)$/;
    const WA_SKIP = /^(<(media omitted|pominięto multimedia|załączono:?.*)>|‎?(image|video|audio|sticker|gif|document) omitted|null|ta wiadomość została usunięta|this message was deleted|wiadomość usunięta)/i;

    function waDate(a, b, c, h, mi, s, ampm, dayFirst) {
        let d, m, y;
        if (+a > 31) { y = +a; m = +b; d = +c; }            // 2026-12-03
        else if (dayFirst) { d = +a; m = +b; y = +c; }
        else { m = +a; d = +b; y = +c; }
        if (y < 100) y += 2000;
        let H = +h;
        if (ampm) { const pm = /p/i.test(ampm); if (pm && H < 12) H += 12; if (!pm && H === 12) H = 0; }
        return new Date(y, m - 1, d, H, +mi, s ? +s : 0);
    }

    function parseWhatsApp(text) {
        const lines = String(text).replace(/\r/g, '').split('\n');
        // Ustal kolejność dzień/miesiąc: jeśli gdziekolwiek pierwsza liczba > 12 → dzień pierwszy.
        let dayFirst = null;
        for (const l of lines) {
            const m = WA_LINE.exec(l);
            if (!m) continue;
            if (+m[1] > 12 && +m[1] <= 31) { dayFirst = true; break; }
            if (+m[2] > 12) { dayFirst = false; break; }
        }
        // Niejednoznaczne: AM/PM → format amerykański (miesiąc pierwszy), inaczej polski (dzień pierwszy).
        if (dayFirst === null) dayFirst = !lines.some(l => { const m = WA_LINE.exec(l); return m && m[7]; });

        const msgs = [];
        for (const l of lines) {
            const m = WA_LINE.exec(l);
            if (m) {
                msgs.push({ date: waDate(m[1], m[2], m[3], m[4], m[5], m[6], m[7], dayFirst), sender: m[8].replace(/^[‎‏~\s]+/, '').trim(), text: m[9] });
            } else if (msgs.length && l.trim()) {
                msgs[msgs.length - 1].text += '\n' + l;
            }
        }
        return msgs.filter(m => !WA_SKIP.test(m.text.trim()));
    }

    function waSenders(msgs) {
        const c = {};
        for (const m of msgs) c[m.sender] = (c[m.sender] || 0) + 1;
        return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    }

    /** opts: { me: [aliasy], chatName, sinceDays, defaultHour } */
    function extractWhatsApp(msgs, opts = {}) {
        const senders = waSenders(msgs).map(s => s.name);
        const others = senders.filter(n => !X.isMeName(n, opts.me));
        const counterpart = others.length === 1 ? others[0] : (opts.chatName || null);
        const since = opts.sinceDays ? Date.now() - opts.sinceDays * 86400e3 : 0;
        const out = [];
        for (const m of msgs) {
            if (m.date.getTime() < since) continue;
            const senderIsMe = X.isMeName(m.sender, opts.me);
            const cands = X.analyzeText(m.text, { sender: m.sender, senderIsMe, counterpart, me: opts.me, ref: m.date, defaultHour: opts.defaultHour });
            for (const c of cands) {
                out.push(Object.assign(c, {
                    source: 'whatsapp',
                    sourceRef: (opts.chatName ? opts.chatName + ' · ' : '') + m.sender + ', ' + m.date.toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }),
                    sentAt: m.date.toISOString(),
                }));
            }
        }
        return out;
    }

    async function readWhatsAppFile(file) {
        if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
            const zip = await root.JSZip.loadAsync(file);
            const txt = Object.values(zip.files).find(f => /\.txt$/i.test(f.name));
            if (!txt) throw new Error('W archiwum nie ma pliku .txt z czatem.');
            return { text: await txt.async('string'), chatName: chatNameFrom(file.name) };
        }
        return { text: await file.text(), chatName: chatNameFrom(file.name) };
    }
    function chatNameFrom(fn) {
        const m = /(?:WhatsApp Chat (?:with|-)|Czat WhatsApp z(?: użytkownikiem)?|Rozmowa WhatsApp z)\s*(.+?)(?:\.txt|\.zip)?$/i.exec(fn);
        return m ? m[1].trim() : null;
    }
    function loadScript(src) {
        return new Promise((res, rej) => {
            if ([...document.scripts].some(s => s.src === src)) return res();
            const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Nie udało się wczytać ' + src));
            document.head.appendChild(s);
        });
    }

    // ---------- E-mail ----------
    function decodeQP(s) {
        return s.replace(/=\r?\n/g, '').replace(/(=[0-9A-F]{2})+/gi, m => {
            const bytes = m.split('=').filter(Boolean).map(h => parseInt(h, 16));
            try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); } catch (e) { return m; }
        });
    }
    function decodeB64(s, charset) {
        try {
            const bin = atob(s.replace(/\s+/g, ''));
            const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
            return new TextDecoder(charset || 'utf-8').decode(bytes);
        } catch (e) { return ''; }
    }
    function decodeWords(h) { // =?UTF-8?B?...?= / =?UTF-8?Q?...?=
        return h.replace(/=\?([^?]+)\?([BQbq])\?([^?]*)\?=/g, (_, cs, enc, txt) => {
            if (/b/i.test(enc)) return decodeB64(txt, cs);
            const bytes = []; const s = txt.replace(/_/g, ' ');
            for (let i = 0; i < s.length; i++) {
                if (s[i] === '=' && /[0-9A-F]{2}/i.test(s.substr(i + 1, 2))) { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
                else bytes.push(s.charCodeAt(i));
            }
            try { return new TextDecoder(cs).decode(new Uint8Array(bytes)); } catch (e) { return txt; }
        }).replace(/\?=\s+=\?/g, '');
    }
    function splitHead(raw) {
        const i = raw.search(/\r?\n\r?\n/);
        const head = i < 0 ? raw : raw.slice(0, i);
        const body = i < 0 ? '' : raw.slice(i).replace(/^\r?\n\r?\n/, '');
        const headers = {};
        head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => {
            const m = /^([\w-]+):\s*(.*)$/.exec(l);
            if (m) headers[m[1].toLowerCase()] = m[2];
        });
        return { headers, body };
    }
    function htmlToText(h) {
        return h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
            .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
    }
    function partText(raw) {
        const { headers, body } = splitHead(raw);
        const ct = headers['content-type'] || 'text/plain';
        const bm = /boundary="?([^";]+)"?/i.exec(ct);
        if (/multipart/i.test(ct) && bm) {
            const parts = body.split('--' + bm[1]).slice(1).filter(p => !/^--/.test(p));
            let plain = '', html = '';
            for (const p of parts) {
                const r = partText(p.replace(/^\r?\n/, ''));
                if (r.type === 'plain' && !plain) plain = r.text; else if (r.type === 'html' && !html) html = r.text;
            }
            return plain ? { type: 'plain', text: plain } : { type: 'plain', text: htmlToText(html) };
        }
        const cs = (/charset="?([^";]+)"?/i.exec(ct) || [])[1] || 'utf-8';
        const cte = (headers['content-transfer-encoding'] || '').toLowerCase();
        let text = body;
        if (cte === 'base64') text = decodeB64(body, cs);
        else if (cte === 'quoted-printable') text = decodeQP(body);
        if (/text\/html/i.test(ct)) return { type: 'html', text };
        if (/text\/plain/i.test(ct) || !/\//.test(ct)) return { type: 'plain', text };
        return { type: 'other', text: '' };
    }
    /** Ucina cytowaną historię i stopkę. */
    function stripQuoted(t) {
        const lines = t.split(/\r?\n/);
        const out = [];
        for (const l of lines) {
            if (/^\s*>/.test(l)) continue;
            if (/^(W dniu .* (napisał|napisała|pisze)|On .* wrote:|-----\s*(Original Message|Wiadomość oryginalna)|Od:\s.*|From:\s.*|-- ?$)/i.test(l.trim())) break;
            out.push(l);
        }
        return out.join('\n');
    }
    function parseEmail(raw) {
        const { headers } = splitHead(raw);
        const body = stripQuoted(partText(raw).text || '');
        return {
            from: decodeWords(headers['from'] || ''),
            to: decodeWords(headers['to'] || ''),
            subject: decodeWords(headers['subject'] || '(bez tematu)'),
            date: headers['date'] ? new Date(headers['date']) : new Date(),
            body,
        };
    }
    function parseMbox(raw) {
        return String(raw).split(/^From .*$/m).map(s => s.replace(/^\r?\n/, '')).filter(s => s.trim()).map(parseEmail);
    }
    function senderName(from) {
        const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(from);
        return m ? (m[1].trim() || m[2]) : from.trim();
    }
    function extractEmails(mails, opts = {}) {
        const out = [];
        for (const m of mails) {
            const sName = senderName(m.from);
            const senderIsMe = X.isMeName(m.from, opts.me) || X.isMeName(sName, opts.me);
            const counterpart = senderIsMe ? senderName(m.to.split(',')[0] || '') : sName;
            const ref = isNaN(m.date) ? new Date() : m.date;
            const cands = X.analyzeText(m.subject + '.\n' + m.body, { sender: sName, senderIsMe, counterpart, me: opts.me, ref, defaultHour: opts.defaultHour });
            for (const c of cands) out.push(Object.assign(c, { source: 'e-mail', sourceRef: `„${m.subject}” · ${sName}`, sentAt: ref.toISOString() }));
        }
        return out;
    }

    // ---------- Notatki / transkrypcje ----------
    function extractNotes(text, opts = {}) {
        return X.analyzeText(text, { me: opts.me, ref: opts.ref || new Date(), defaultHour: opts.defaultHour })
            .map(c => Object.assign(c, { source: opts.source || 'spotkanie', sourceRef: opts.sourceRef || null }));
    }

    root.Importers = { parseWhatsApp, waSenders, extractWhatsApp, readWhatsAppFile, parseEmail, parseMbox, extractEmails, extractNotes, stripQuoted };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.Importers;
})(typeof self !== 'undefined' ? self : this);
