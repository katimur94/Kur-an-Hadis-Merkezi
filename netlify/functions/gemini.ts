// Serverseitiger Gemini-Proxy: Der API-Key lebt ausschließlich in
// process.env.GEMINI_API_KEY und landet nie im Client-Bundle.
// Aufruf vom Client: POST /.netlify/functions/gemini
//   { model, contents, config }  → { text }
//   { action: "resolveModel" }   → { model }
import { GoogleGenAI } from "@google/genai";

const MODEL_CANDIDATES: readonly string[] = [
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-3-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
];
const FALLBACK_MODEL = MODEL_CANDIDATES[1];

// Nur diese Modelle dürfen über den Proxy angefragt werden (Schutz vor Missbrauch
// mit teuren Modellen oder fremden Zwecken). Kostenloses AI-Studio-Kontingent.
const ALLOWED_MODELS = new Set<string>(MODEL_CANDIDATES);

// Obergrenze für die Antwortlänge, damit einzelne Anfragen das Kontingent nicht leeren.
const MAX_OUTPUT_TOKENS = 16384;

// Netlify beendet die Funktion nach etwa 30 s mit einem unklaren Fehler. Vorher
// selbst abbrechen, damit der Nutzer eine verständliche Meldung bekommt.
const REQUEST_TIMEOUT_MS = 26_000;
const SHORT_REQUEST_TIMEOUT_MS = 12_000;

// Einfache Mengenbegrenzung pro IP und warmer Instanz (best effort, kein Login nötig).
const RATE_PER_MINUTE = 20;
const RATE_PER_DAY = 400;
const requestLog = new Map<string, number[]>();
const isRateLimited = (ip: string): boolean => {
    const now = Date.now();
    const list = (requestLog.get(ip) ?? []).filter(t => now - t < 24 * 60 * 60 * 1000);
    const lastMinute = list.filter(t => now - t < 60_000).length;
    if (lastMinute >= RATE_PER_MINUTE || list.length >= RATE_PER_DAY) {
        requestLog.set(ip, list);
        return true;
    }
    list.push(now);
    requestLog.set(ip, list);
    if (requestLog.size > 10_000) requestLog.clear();
    return false;
};

// Netlify Functions akzeptieren ~6 MB Payload; etwas Puffer für Header/JSON-Overhead lassen.
const MAX_BODY_BYTES = 5.5 * 1024 * 1024;

// ---------------------------------------------------------------------------
// TDV İslâm Ansiklopedisi (für action "tdvResearch")
// ---------------------------------------------------------------------------
const TDV_BASE = 'https://islamansiklopedisi.org.tr';
const tdvSlug = (term: string) => term.toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const normUrl = (u: unknown) => String(u ?? '').trim().replace(/^http:/, 'https:').replace(/\/+$/, '');

const tdvPrompt = (question: string, urls: string[]) => `Aşağıdaki TDV İslâm Ansiklopedisi sayfalarını oku (bazıları olmayabilir, onları atla):
${urls.join('\n')}

Soru: "${question}"

Görev: Hanefî, Şâfiî, Mâlikî ve Hanbelî mezheplerinin bu sorudaki görüşünü SADECE okuduğun sayfa metnine dayanarak çıkar. Kendi bilgini ekleme.
Her mezhep için:
- "position": görüşün 1-3 cümlelik sade Türkçe özeti.
- "quote": sayfadan o mezhebin görüşünü gösteren, kelimesi kelimesine kopyalanmış kısa bir cümle (en fazla 300 karakter). Alıntıda mezhebin ya da imamının adı (Hanefî/Ebû Hanîfe, Şâfiî, Mâlik/Mâlikî, Hanbelî/Ahmed b. Hanbel) açıkça geçmeli; genel tanım cümlesi alıntılama.
- "url": alıntının geçtiği sayfanın adresi (yukarıdaki listeden).
Sayfada bir mezhebin görüşü adıyla geçmiyorsa o mezhebi listeye KOYMA (tahmin etme, başka mezhebin görüşünü ona yükleme).
Cevabı SADECE şu biçimde JSON olarak ver, başka bir şey yazma:
{"positions":[{"madhab":"Hanefî","position":"...","quote":"...","url":"..."}],"title":"okunan maddenin başlığı"}`;

const MADHABS: [RegExp, string][] = [[/hanef/i, 'Hanefi'], [/[şs][aâ]f/i, 'Şafii'], [/m[aâ]lik/i, 'Maliki'], [/hanbel/i, 'Hanbeli']];
// Das Zitat muss den Mezhep (oder seinen Imam) selbst nennen, sonst ist es kein Beleg für dessen Ansicht.
const MADHAB_IN_QUOTE: Record<string, RegExp> = {
    Hanefi: /Hanef[iî]|Eb[uû] Han[iî]fe/i,
    'Şafii': /[ŞS][aâ]f[iî]/i,
    Maliki: /M[aâ]lik/i,
    Hanbeli: /Hanbel/i,
};

const parseTdvPositions = (text: string, read: string[]) => {
    const jsonText = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    let data: any;
    try { data = JSON.parse(jsonText); } catch { return []; }
    const title = typeof data?.title === 'string' ? data.title.replace(/\s*-\s*TDV.*$/i, '').trim().slice(0, 80) : '';
    const seen = new Set<string>();
    const out: { madhab: string; position: string; quote: string; url: string; title: string }[] = [];
    for (const p of Array.isArray(data?.positions) ? data.positions : []) {
        const madhab = MADHABS.find(([re]) => re.test(String(p?.madhab ?? '')))?.[1];
        const url = normUrl(p?.url);
        const position = String(p?.position ?? '').trim().slice(0, 700);
        const quote = String(p?.quote ?? '').trim().replace(/^["“”']+|["“”']+$/g, '').slice(0, 400);
        // Nur übernehmen, wenn Google die genannte Seite wirklich gelesen hat und ein Zitat da ist.
        if (!madhab || seen.has(madhab) || !position || quote.length < 20 || !read.includes(url)) continue;
        // Ein Satz darf mehrere Mezhepler belegen (z. B. „Şâfiî ve Hanbelîler’e göre …“), muss sie aber nennen.
        if (!MADHAB_IN_QUOTE[madhab].test(quote)) continue;
        seen.add(madhab);
        out.push({ madhab, position, quote, url, title });
    }
    return out;
};

const jsonResponse = (status: number, data: unknown, extraHeaders: Record<string, string> = {}): Response =>
    new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
    });

// CORS auf die eigene Origin beschränken. Same-Origin-Requests des SPA-Bundles
// laufen ohnehin gegen denselben Host; alles andere wird abgewiesen.
const getAllowedOrigin = (req: Request): string | null => {
    const origin = req.headers.get('origin');
    if (!origin) return null; // kein Origin-Header (same-origin GET/POST, curl) → kein CORS nötig
    let originHost: string;
    try { originHost = new URL(origin).host; } catch { return null; }
    const requestHost = req.headers.get('host');
    if (requestHost && originHost === requestHost) return origin;
    const configured = [process.env.ALLOWED_ORIGIN, process.env.URL, process.env.DEPLOY_PRIME_URL]
        .filter((v): v is string => !!v);
    for (const entry of configured) {
        try { if (new URL(entry).host === originHost) return origin; } catch { /* ignore */ }
    }
    return null;
};

export default async (req: Request, context?: { ip?: string }): Promise<Response> => {
    const origin = req.headers.get('origin');
    const allowedOrigin = getAllowedOrigin(req);
    const corsHeaders: Record<string, string> = allowedOrigin
        ? {
            'Access-Control-Allow-Origin': allowedOrigin,
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Vary': 'Origin',
        }
        : {};

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: allowedOrigin || !origin ? 204 : 403, headers: corsHeaders });
    }
    if (req.method !== 'POST') {
        return jsonResponse(405, { error: 'Method not allowed' }, corsHeaders);
    }
    if (origin && !allowedOrigin) {
        return jsonResponse(403, { error: 'Forbidden origin' }, corsHeaders);
    }

    const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
    if (isRateLimited(clientIp)) {
        return jsonResponse(429, { error: 'Çok sık istek gönderildi. Lütfen bir dakika bekleyip tekrar deneyin.' }, corsHeaders);
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!apiKey) {
        return jsonResponse(500, { error: 'GEMINI_API_KEY sunucuda yapılandırılmamış.' }, corsHeaders);
    }

    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY_BYTES) {
        return jsonResponse(413, {
            error: 'İstek çok büyük: ses kaydı sunucu limitini (yaklaşık 6 MB) aşıyor. Lütfen daha kısa bir kayıtla tekrar deneyin.',
        }, corsHeaders);
    }

    let body: any;
    try { body = JSON.parse(rawBody); } catch {
        return jsonResponse(400, { error: 'Invalid JSON body' }, corsHeaders);
    }

    const ai = new GoogleGenAI({ apiKey });

    if (body?.action === 'resolveModel') {
        try {
            const available = new Set<string>();
            const pager: any = await (ai.models as any).list();
            for await (const entry of pager) {
                const name = (entry?.name ?? entry?.model ?? '') as string;
                if (name) available.add(name.replace(/^models\//, ''));
            }
            const model = MODEL_CANDIDATES.find(c => available.has(c)) ?? FALLBACK_MODEL;
            return jsonResponse(200, { model }, corsHeaders);
        } catch (err) {
            console.warn('[gemini fn] models.list failed, falling back to', FALLBACK_MODEL, err);
            return jsonResponse(200, { model: FALLBACK_MODEL }, corsHeaders);
        }
    }

    // Mezhep-Ansichten aus der TDV İslâm Ansiklopedisi: Gemini liest die Artikel über
    // Googles eigenen Zugang ("URL-Kontext"). Unser Server ruft TDV nicht selbst ab.
    // Prompt, Werkzeug und erlaubte Adressen legt der Server fest, nicht der Browser.
    if (body?.action === 'tdvResearch') {
        const question = String(body.question ?? '').slice(0, 500).trim();
        const terms: string[] = (Array.isArray(body.terms) ? body.terms : [])
            .filter((t: unknown) => typeof t === 'string' && t.trim()).slice(0, 2);
        const urls = [...new Set(terms.flatMap(t => { const slug = tdvSlug(t); return slug ? [`${TDV_BASE}/${slug}--fikih`, `${TDV_BASE}/${slug}`] : []; }))].slice(0, 4);
        const model = ALLOWED_MODELS.has(body.model) ? body.model : MODEL_CANDIDATES[0];
        if (!question || !urls.length) return jsonResponse(200, { positions: [], read: [] }, corsHeaders);
        try {
            const response: any = await Promise.race([
                ai.models.generateContent({
                    model,
                    contents: tdvPrompt(question, urls),
                    config: { tools: [{ urlContext: {} }], maxOutputTokens: 2048, temperature: 0.1, thinkingConfig: { thinkingLevel: 'low' } } as any,
                }),
                // Lange Artikel (z. B. „Zekât“) brauchen über 14 s. Läuft parallel zur restlichen Antwort.
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('PROXY_TIMEOUT')), REQUEST_TIMEOUT_MS)),
            ]);
            const meta: any[] = response.candidates?.[0]?.urlContextMetadata?.urlMetadata ?? [];
            const read = meta
                .filter(m => /SUCCESS/.test(String(m?.urlRetrievalStatus)) && urls.includes(normUrl(m?.retrievedUrl)))
                .map(m => normUrl(m.retrievedUrl));
            return jsonResponse(200, { positions: parseTdvPositions(response.text ?? '', read), read, tried: urls.length }, corsHeaders);
        } catch (err: any) {
            console.warn('[gemini fn] tdvResearch failed', err?.message ?? err);
            const raw = String(err?.message ?? err);
            const reason = raw === 'PROXY_TIMEOUT' ? 'timeout' : /RESOURCE_EXHAUSTED|quota|429/i.test(raw) ? 'quota' : /UNAVAILABLE|503/i.test(raw) ? 'busy' : raw.slice(0, 160);
            return jsonResponse(200, { positions: [], read: [], failed: true, reason }, corsHeaders);
        }
    }

    const { model, contents, config } = body ?? {};
    if (typeof model !== 'string' || !model || contents === undefined || contents === null) {
        return jsonResponse(400, { error: '"model" ve "contents" alanları zorunludur.' }, corsHeaders);
    }

    if (!ALLOWED_MODELS.has(model)) {
        return jsonResponse(400, { error: 'Bu model kullanılamaz.' }, corsHeaders);
    }
    const safeConfig = { ...(config && typeof config === 'object' ? config : {}) } as Record<string, unknown>;
    // Werkzeuge (z. B. Websuche, Code-Ausführung) sind über den öffentlichen Proxy nicht erlaubt.
    delete safeConfig.tools;
    delete safeConfig.toolConfig;
    const requestedMax = Number(safeConfig.maxOutputTokens);
    safeConfig.maxOutputTokens = Number.isFinite(requestedMax) && requestedMax > 0
        ? Math.min(requestedMax, MAX_OUTPUT_TOKENS)
        : MAX_OUTPUT_TOKENS;
    // Wenig "Nachdenken" halbiert die Antwortzeit (gemessen: 11 s → 5 s) und
    // verhindert, dass lange Antworten in das Zeitlimit der Funktion laufen.
    if (!safeConfig.thinkingConfig) safeConfig.thinkingConfig = { thinkingLevel: 'low' };

    try {
        const response = await Promise.race([
            ai.models.generateContent({ model, contents, config: safeConfig }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('PROXY_TIMEOUT')),
                // Kurze Anfragen brauchen normalerweise 1–3 s. Hängt Gemini, lieber früh abbrechen,
                // damit der Browser es sofort noch einmal versuchen kann.
                (safeConfig.maxOutputTokens as number) <= 1024 ? SHORT_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS)),
        ]);
        return jsonResponse(200, { text: response.text ?? '' }, corsHeaders);
    } catch (err: any) {
        console.error('[gemini fn] generateContent failed', err);
        const raw = typeof err?.message === 'string' ? err.message : '';
        if (raw === 'PROXY_TIMEOUT') {
            return jsonResponse(504, { error: 'Yapay zekâ cevabı çok uzun sürdü. Lütfen soruyu biraz daha kısa sorup tekrar deneyin.' }, corsHeaders);
        }
        if (/RESOURCE_EXHAUSTED|quota|429/i.test(raw)) {
            return jsonResponse(429, { error: 'Yapay zekâ kullanım kotası şu an dolu. Lütfen birkaç dakika sonra tekrar deneyin.' }, corsHeaders);
        }
        if (/UNAVAILABLE|overloaded|503/i.test(raw)) {
            return jsonResponse(503, { error: 'Yapay zekâ servisi şu an yoğun. Lütfen biraz sonra tekrar deneyin.' }, corsHeaders);
        }
        return jsonResponse(502, { error: 'Yapay zekâ isteği başarısız oldu.' }, corsHeaders);
    }
};
