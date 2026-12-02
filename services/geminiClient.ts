// Gemini-Zugriff läuft ausschließlich über die Netlify Function
// /.netlify/functions/gemini — der API-Key liegt nur serverseitig
// (process.env.GEMINI_API_KEY) und ist nicht mehr im Client-Bundle.

const PROXY_ENDPOINT = '/.netlify/functions/gemini';

const FALLBACK_MODEL = 'gemini-3.1-flash-lite-preview';
const CACHE_KEY = 'dijitalmedrese:gemini-model';
const CACHE_TS_KEY = 'dijitalmedrese:gemini-model-resolved-at';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const GEMINI_MODEL = FALLBACK_MODEL;

export interface GenerateContentRequest {
    model: string;
    contents: unknown;
    config?: unknown;
}

export interface GenerateContentProxyResponse {
    text: string;
}

/** Ruft die Gemini-API über den serverseitigen Netlify-Proxy auf. */
export const generateViaProxy = async (request: GenerateContentRequest): Promise<GenerateContentProxyResponse> => {
    try {
        return await generateOnce(request);
    } catch (err) {
        // Überlastung (503) oder ein hängender Aufruf (504) ist bei Gemini oft nur kurz:
        // einmal erneut versuchen (im Test klappte der zweite Versuch in 1–2 s).
        if (err instanceof ProxyHttpError && (err.status === 503 || err.status === 504)) {
            await new Promise(r => setTimeout(r, err.status === 503 ? 2000 : 300));
            return generateOnce(request);
        }
        throw err;
    }
};

class ProxyHttpError extends Error {
    constructor(message: string, public status: number) { super(message); }
}

const generateOnce = async (request: GenerateContentRequest): Promise<GenerateContentProxyResponse> => {
    let res: Response;
    // Timeout, damit die UI bei hängenden Verbindungen nicht endlos im Lade-Zustand bleibt.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    try {
        res = await fetch(PROXY_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
            signal: controller.signal,
        });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
            throw new Error('Yapay zekâ isteği zaman aşımına uğradı. Lütfen tekrar deneyin.');
        }
        throw new Error('Yapay zekâ servisine ulaşılamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
        clearTimeout(timeout);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
        const fallback = res.status === 502 || res.status === 504
            ? 'Yapay zekâ zamanında cevap veremedi.'
            : `Yapay zekâ hatası (HTTP ${res.status}).`;
        throw new ProxyHttpError((data && typeof data.error === 'string' && data.error) || fallback, res.status);
    }
    return { text: typeof data?.text === 'string' ? data.text : '' };
};

// Gleiche Aufruf-Form wie der bisherige GoogleGenAI-Client
// (ai.models.generateContent(...) → { text }), damit alle Aufrufstellen
// (FiqhChat, IlmiArastirma, MoodAyahModal, …) unverändert funktionieren.
export interface GeminiProxyClient {
    models: {
        generateContent: (request: GenerateContentRequest) => Promise<GenerateContentProxyResponse>;
    };
}

const proxyClient: GeminiProxyClient = {
    models: {
        generateContent: generateViaProxy,
    },
};

export const getGeminiClient = (): GeminiProxyClient => proxyClient;

const readCachedModel = (): string | null => {
    try {
        const cached = localStorage.getItem(CACHE_KEY);
        const at = Number(localStorage.getItem(CACHE_TS_KEY) ?? '0');
        if (cached && Date.now() - at < CACHE_TTL_MS) return cached;
    } catch { /* localStorage unavailable (SSR / privacy mode) */ }
    return null;
};

const writeCachedModel = (model: string): void => {
    try {
        localStorage.setItem(CACHE_KEY, model);
        localStorage.setItem(CACHE_TS_KEY, String(Date.now()));
    } catch { /* ignore */ }
};

let resolvedModel: string | null = null;
let resolvingPromise: Promise<string> | null = null;

export const getGeminiModel = async (): Promise<string> => {
    if (resolvedModel) return resolvedModel;

    const cached = readCachedModel();
    if (cached) {
        resolvedModel = cached;
        return cached;
    }

    if (resolvingPromise) return resolvingPromise;

    resolvingPromise = (async () => {
        try {
            const res = await fetch(PROXY_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'resolveModel' }),
            });
            const data = await res.json().catch(() => null);
            const pick = res.ok && typeof data?.model === 'string' && data.model ? data.model : FALLBACK_MODEL;
            resolvedModel = pick;
            writeCachedModel(pick);
            return pick;
        } catch (err) {
            console.warn('[geminiClient] resolveModel failed, falling back to', FALLBACK_MODEL, err);
            resolvedModel = FALLBACK_MODEL;
            return FALLBACK_MODEL;
        } finally {
            resolvingPromise = null;
        }
    })();

    return resolvingPromise;
};

export const resetGeminiModelCache = (): void => {
    resolvedModel = null;
    try {
        localStorage.removeItem(CACHE_KEY);
        localStorage.removeItem(CACHE_TS_KEY);
    } catch { /* ignore */ }
};

export interface TdvPosition { madhab: string; position: string; quote: string; url: string; title: string }

/**
 * Lässt Gemini die passenden Artikel der TDV İslâm Ansiklopedisi lesen (über Googles
 * eigenen Zugang) und die Mezhep-Ansichten mit wörtlichem Zitat herausziehen.
 * Fehler sind nicht schlimm: dann bleibt es bei der ungeprüften Zusammenfassung.
 */
export const researchTdv = async (question: string, terms: string[]): Promise<TdvPosition[]> => {
    if (!terms.length) return [];
    const model = await getGeminiModel().catch(() => FALLBACK_MODEL);
    const attempt = async (): Promise<{ positions: TdvPosition[]; failed: boolean }> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 29_000);
        try {
            const res = await fetch(PROXY_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'tdvResearch', model, question, terms }),
                signal: controller.signal,
            });
            if (!res.ok) return { positions: [], failed: res.status === 503 };
            const data = await res.json();
            // Nur bei "überlastet" lohnt ein zweiter Versuch; ein Zeitüberschreiten würde sich wiederholen.
            return { positions: Array.isArray(data?.positions) ? data.positions as TdvPosition[] : [], failed: data?.reason === 'busy' };
        } catch {
            return { positions: [], failed: false };
        } finally {
            clearTimeout(timer);
        }
    };
    const first = await attempt();
    return first.failed ? (await attempt()).positions : first.positions;
};
