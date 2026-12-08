/* Talerz — zdjęcie posiłku → szacunek składników, gramów i kcal.
 * Dwie drogi:
 *  1) w Claude (apka otwarta jako artefakt na claude.ai): capability `sample`, bez klucza, w ramach konta Claude,
 *  2) jako samodzielna apka (PWA): Claude API z własnym kluczem zapisanym tylko na tym urządzeniu.
 * Kalorie liczymy z naszej bazy produktów; Claude rozpoznaje, co jest na talerzu i ile to waży. */
(function (root) {
    const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.13.0';
    const MODEL = 'claude-opus-5-5';

    let samplePromise = null;
    function getSample() {
        if (!samplePromise) {
            samplePromise = (async () => {
                if (!root.claude || typeof root.claude.use !== 'function') return null;
                try {
                    const s = await root.claude.use('sample');
                    if (!s) return null;
                    const lim = s.limits ? await s.limits() : null;
                    return lim && lim.images ? s : null;
                } catch (e) { return null; }
            })();
        }
        return samplePromise;
    }

    // Zmniejsz zdjęcie (dłuższy bok max 1024 px, JPEG) — szybciej i taniej.
    async function shrink(file, max = 1024) {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Nie umiem otworzyć tego zdjęcia.')); i.src = url; });
            const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
            const c = document.createElement('canvas');
            c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
            return { blob, preview: c.toDataURL('image/jpeg', 0.7) };
        } finally { URL.revokeObjectURL(url); }
    }

    const blobToB64 = blob => new Promise((res, rej) => {
        const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob);
    });

    function prompt(foods) {
        const list = foods.map(f => `${f.id} | ${f.name} | ${Math.round(f.kcal)} kcal/100 g`).join('\n');
        return `Jesteś doświadczonym dietetykiem. Na zdjęciu jest posiłek (dieta wegetariańska, keto).
Rozpoznaj każdy widoczny składnik i oszacuj jego wagę w gramach tak, jak leży na talerzu (po przygotowaniu).
Do skali użyj talerza, sztućców, dłoni i opakowań. Uwzględnij tłuszcz do smażenia, sosy i dressingi, jeśli je widać.
Jeśli składnik jest na liście poniżej, podaj jego id w polu food_id. Jajko na twardo, sadzone, jajecznica i surowe jajko mają osobne id.
Jeśli go nie ma, wpisz food_id "" i podaj własne wartości na 100 g (kcal, białko, tłuszcz, węglowodany BEZ błonnika, błonnik).
Gdy na zdjęciu nie ma jedzenia, zwróć pustą listę items i wyjaśnij w note.
note: jedno-dwa krótkie zdania po polsku (co widzisz, co było trudne do oceny). Bez mięsa, ryb i owoców morza w bazie: jeśli je widzisz, nazwij je wprost.

LISTA PRODUKTÓW (id | nazwa | kcal/100 g):
${list}`;
    }

    const SCHEMA = {
        type: 'object',
        additionalProperties: false,
        required: ['items', 'note'],
        properties: {
            note: { type: 'string' },
            items: {
                type: 'array',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['food_id', 'name', 'grams', 'kcal_100', 'p_100', 'f_100', 'c_100', 'fib_100', 'confidence'],
                    properties: {
                        food_id: { type: 'string' },
                        name: { type: 'string' },
                        grams: { type: 'number' },
                        kcal_100: { type: 'number' },
                        p_100: { type: 'number' },
                        f_100: { type: 'number' },
                        c_100: { type: 'number' },
                        fib_100: { type: 'number' },
                        confidence: { type: 'string', enum: ['wysoka', 'średnia', 'niska'] },
                    },
                },
            },
        },
    };
    const FORMAT_HINT = `Odpowiedz wyłącznie JSON-em: {"items":[{"food_id":"","name":"","grams":0,"kcal_100":0,"p_100":0,"f_100":0,"c_100":0,"fib_100":0,"confidence":"wysoka|średnia|niska"}],"note":""}`;

    async function viaSample(sample, blob, foods) {
        const out = await sample.json(prompt(foods) + '\n\n' + FORMAT_HINT, { images: [blob], modelTier: 'default', cache: false });
        return out;
    }

    async function viaApi(key, blob, foods) {
        const { default: Anthropic } = await import(SDK_URL);
        const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
        const data = await blobToB64(blob);
        const res = await client.beta.messages.create({
            model: MODEL,
            max_tokens: 16000,
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
            messages: [{
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
                    { type: 'text', text: prompt(foods) },
                ],
            }],
        });
        if (res.stop_reason === 'refusal') throw new Error('Claude nie ocenił tego zdjęcia. Spróbuj innego ujęcia.');
        if (res.stop_reason === 'max_tokens') throw new Error('Odpowiedź się ucięła, spróbuj jeszcze raz.');
        const txt = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
        return JSON.parse(txt);
    }

    // Zamień odpowiedź na pozycje talerza; nieznane produkty dostają własny wpis w bazie.
    function normalize(out, foodsById) {
        const items = [];
        for (const it of (out && Array.isArray(out.items) ? out.items : [])) {
            const g = Math.round(Number(it.grams));
            if (!(g > 0 && g < 3000)) continue;
            const known = it.food_id && foodsById[it.food_id];
            if (known) { items.push({ food: known.id, g, name: known.name, confidence: it.confidence }); continue; }
            const num = (x, max) => { const v = Number(x); return v >= 0 && v <= max ? Math.round(v * 10) / 10 : 0; };
            const kcal = num(it.kcal_100, 950);
            if (!kcal) continue;
            items.push({
                food: null, g, name: String(it.name || 'Nieznany składnik').slice(0, 60), confidence: it.confidence,
                per100: { kcal, p: num(it.p_100, 100), f: num(it.f_100, 100), c: num(it.c_100, 100), fib: num(it.fib_100, 100) },
            });
        }
        return { items, note: String((out && out.note) || '').slice(0, 400) };
    }

    async function mode(getKey) {
        if (await getSample()) return 'claude';
        return getKey() ? 'api' : null;
    }

    async function analyze(file, foods, foodsById, getKey) {
        const { blob, preview } = await shrink(file);
        const sample = await getSample();
        let out;
        if (sample) out = await viaSample(sample, blob, foods);
        else if (getKey()) out = await viaApi(getKey(), blob, foods);
        else throw new Error('Brak połączenia z Claude: dodaj klucz API w Profilu albo otwórz apkę w Claude.');
        return { ...normalize(out, foodsById), preview };
    }

    root.TalerzPhoto = { analyze, mode, getSample, normalize };
})(typeof self !== 'undefined' ? self : this);
