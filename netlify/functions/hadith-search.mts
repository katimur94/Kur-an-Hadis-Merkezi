// Volltextsuche über echte Hadis-Sammlungen (fawazahmed0/hadith-api, jsDelivr-CDN).
// Die Suche liefert nur Kandidaten aus der Datenbank. Die KI darf danach nur
// aus diesen Kandidaten auswählen, sie schreibt nie selbst Hadistexte.
//
// POST /.netlify/functions/hadith-search
//   { keywords: string[], limit?: number, offset?: number, excludeIds?: string[] }
//   → { candidates: Candidate[], total: number }

const CDN = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions';

// Reihenfolge = Priorität bei gleicher Punktzahl.
const BOOKS = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik', 'nawawi', 'qudsi'] as const;
type BookKey = typeof BOOKS[number];

// Bücher, deren Hadise als Ganzes als sahih gelten (keine Einzelbewertung im Datensatz).
const SAHIH_BOOKS = new Set<BookKey>(['bukhari', 'muslim']);

export type GradeClass = 'sahih' | 'hasan' | 'daif' | 'mawdu' | 'mauquf' | 'unknown';

interface RawHadith {
    hadithnumber: number;
    arabicnumber?: number | string;
    text: string;
    grades?: { name: string; grade: string }[];
    reference?: { book: number; hadith: number };
}

interface Doc {
    id: string;
    book: BookKey;
    hadithNumber: number;
    arabicNumber: string;
    reference?: { book: number; hadith: number };
    en: string;
    tr: string;
    grades: { name: string; grade: string }[];
    gradeClass: GradeClass;
    length: number;
}

interface Index {
    docs: Doc[];
    vocab: Map<string, number[]>; // token → Dokument-Indizes
    vocabKeys: string[];          // sortiert, für Präfixsuche
}

// ---------------------------------------------------------------------------
// Textnormalisierung (Türkisch + Englisch)
// ---------------------------------------------------------------------------
const TR_MAP: Record<string, string> = {
    'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u',
    'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c', 'â': 'a', 'Â': 'a', 'î': 'i', 'Î': 'i', 'û': 'u', 'Û': 'u',
};

export const normalize = (text: string): string =>
    text
        .replace(/[ıİşŞğĞüÜöÖçÇâÂîÎûÛ]/g, ch => TR_MAP[ch] ?? ch)
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/['’`‘ʼ]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ');

const STOPWORDS = new Set([
    'the', 'and', 'of', 'to', 'a', 'in', 'he', 'that', 'is', 'his', 'was', 'said', 'for', 'it', 'with', 'on', 'as',
    'be', 'by', 'him', 'you', 'who', 'they', 'this', 'from', 'not', 'at', 'have', 'will', 'are', 'or', 'which',
    've', 'bir', 'bu', 'da', 'de', 'ki', 'ile', 'icin', 'o', 'ne', 'gibi', 'olan', 'dedi', 'sonra', 'kadar',
]);

const tokenize = (text: string): string[] =>
    normalize(text).split(/\s+/).filter(t => t.length >= 3 && !STOPWORDS.has(t));

// Leichtes englisches Stemming, damit "prayers"/"praying" auch "prayer" finden.
const stemEn = (t: string): string => {
    if (t.length > 5 && t.endsWith('ing')) return t.slice(0, -3);
    if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
    if (t.length > 4 && t.endsWith('es')) return t.slice(0, -2);
    if (t.length > 4 && t.endsWith('ed')) return t.slice(0, -2);
    if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
    return t;
};

// ---------------------------------------------------------------------------
// Bewertungen (grades) einordnen
// ---------------------------------------------------------------------------
export const classifyGrades = (book: BookKey, grades: { name: string; grade: string }[]): GradeClass => {
    if (SAHIH_BOOKS.has(book)) return 'sahih';
    if (!grades || grades.length === 0) return 'unknown';
    // Al-Albani bevorzugen, sonst erste Bewertung.
    const preferred = grades.find(g => /albani/i.test(g.name)) ?? grades[0];
    const g = (preferred.grade || '').toLowerCase();
    if (/maudu|mawdu|fabricat|mevzu/.test(g)) return 'mawdu';
    if (/da.?if|daeef|weak|munkar|shadh|matruk/.test(g)) return 'daif';
    if (/mauquf|mawquf|maqtu/.test(g)) return 'mauquf';
    if (/sahih/.test(g)) return 'sahih';
    if (/hasan/.test(g)) return 'hasan';
    return 'unknown';
};

// ---------------------------------------------------------------------------
// Index aufbauen (einmal pro warmer Instanz)
// ---------------------------------------------------------------------------
let indexPromise: Promise<Index> | null = null;

const fetchJson = async (url: string, attempts = 3): Promise<any> => {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
            return await res.json();
        } catch (err) {
            lastErr = err;
            await new Promise(r => setTimeout(r, 300 * (i + 1)));
        }
    }
    throw lastErr;
};

export const buildIndex = (data: { book: BookKey; en: RawHadith[]; tr: RawHadith[] }[]): Index => {
    const docs: Doc[] = [];
    const vocab = new Map<string, number[]>();

    for (const { book, en, tr } of data) {
        const trByNumber = new Map<number, RawHadith>();
        for (const h of tr) trByNumber.set(h.hadithnumber, h);

        for (const h of en) {
            // Dezimalnummern (z. B. 402.2) sind "wie oben"-Dubletten ohne eigene Einzeldatei.
            if (!Number.isInteger(h.hadithnumber)) continue;
            const trText = (trByNumber.get(h.hadithnumber)?.text ?? '').trim();
            const enText = (h.text ?? '').trim();
            if (enText.length < 40 && trText.length < 40) continue;

            const grades = h.grades ?? trByNumber.get(h.hadithnumber)?.grades ?? [];
            const docIndex = docs.length;
            docs.push({
                id: `${book}:${h.hadithnumber}`,
                book,
                hadithNumber: h.hadithnumber,
                arabicNumber: String(h.arabicnumber ?? h.hadithnumber),
                reference: h.reference,
                en: enText,
                tr: trText,
                grades,
                gradeClass: classifyGrades(book, grades),
                length: enText.length + trText.length,
            });

            const tokens = new Set<string>();
            for (const t of tokenize(enText)) tokens.add(stemEn(t));
            for (const t of tokenize(trText)) tokens.add(t);
            for (const t of tokens) {
                let list = vocab.get(t);
                if (!list) { list = []; vocab.set(t, list); }
                list.push(docIndex);
            }
        }
    }
    const vocabKeys = [...vocab.keys()].sort();
    return { docs, vocab, vocabKeys };
};

const loadIndex = (): Promise<Index> => {
    if (!indexPromise) {
        indexPromise = (async () => {
            const data = await Promise.all(BOOKS.map(async book => {
                const [en, tr] = await Promise.all([
                    fetchJson(`${CDN}/eng-${book}.min.json`),
                    // Türkisch fehlt für Qudsi; dann leer.
                    fetchJson(`${CDN}/tur-${book}.min.json`).catch(() => ({ hadiths: [] })),
                ]);
                return { book, en: en.hadiths as RawHadith[], tr: tr.hadiths as RawHadith[] };
            }));
            return buildIndex(data);
        })().catch(err => {
            indexPromise = null; // beim nächsten Aufruf neu versuchen
            throw err;
        });
    }
    return indexPromise;
};

// ---------------------------------------------------------------------------
// Suche
// ---------------------------------------------------------------------------
const lowerBound = (arr: string[], target: string): number => {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (arr[mid] < target) lo = mid + 1; else hi = mid;
    }
    return lo;
};

/** Alle Dokumente, die ein Token mit diesem Präfix enthalten (Türkisch ist agglutinierend: namaz → namazı, namazın). */
const docsForTerm = (index: Index, term: string): Set<number> => {
    const result = new Set<number>();
    const exact = index.vocab.get(term);
    if (exact) exact.forEach(d => result.add(d));
    if (term.length >= 5) {
        let i = lowerBound(index.vocabKeys, term);
        let expansions = 0;
        while (i < index.vocabKeys.length && index.vocabKeys[i].startsWith(term) && expansions < 400) {
            index.vocab.get(index.vocabKeys[i])!.forEach(d => result.add(d));
            i++; expansions++;
        }
    }
    return result;
};

export interface Candidate {
    id: string;
    book: BookKey;
    hadithNumber: number;
    arabicNumber: string;
    reference?: { book: number; hadith: number };
    en: string;
    tr: string;
    grades: { name: string; grade: string }[];
    gradeClass: GradeClass;
    score: number;
}

const GRADE_FACTOR: Record<GradeClass, number> = {
    sahih: 1.2, hasan: 1.05, unknown: 0.95, mauquf: 0.7, daif: 0.35, mawdu: 0,
};

export const search = (index: Index, keywords: string[], opts: { limit: number; offset: number; excludeIds: Set<string>; includeWeak: boolean }) => {
    const terms = [...new Set(
        keywords.flatMap(k => tokenize(k)).flatMap(t => [t, stemEn(t)])
    )].slice(0, 40);
    const N = index.docs.length;
    const scores = new Map<number, { score: number; hits: number }>();

    for (const term of terms) {
        const matches = docsForTerm(index, term);
        if (matches.size === 0 || matches.size > N * 0.25) continue; // zu häufig = kein Signal
        const idf = Math.log(1 + N / matches.size);
        for (const d of matches) {
            const entry = scores.get(d) ?? { score: 0, hits: 0 };
            entry.score += idf;
            entry.hits += 1;
            scores.set(d, entry);
        }
    }

    const ranked: Candidate[] = [];
    for (const [d, { score, hits }] of scores) {
        const doc = index.docs[d];
        if (opts.excludeIds.has(doc.id)) continue;
        if (!opts.includeWeak && (doc.gradeClass === 'daif' || doc.gradeClass === 'mawdu')) continue;
        // Mehrere getroffene Begriffe stark belohnen; sehr lange Texte leicht abwerten.
        const coverage = 1 + 0.6 * (hits - 1);
        const lengthPenalty = 1 + Math.max(0, Math.log(doc.length / 900));
        const final = (score * coverage * GRADE_FACTOR[doc.gradeClass]) / lengthPenalty;
        if (final <= 0) continue;
        ranked.push({
            id: doc.id, book: doc.book, hadithNumber: doc.hadithNumber, arabicNumber: doc.arabicNumber,
            reference: doc.reference, en: doc.en, tr: doc.tr, grades: doc.grades, gradeClass: doc.gradeClass,
            score: Math.round(final * 100) / 100,
        });
    }
    ranked.sort((a, b) => b.score - a.score || BOOKS.indexOf(a.book) - BOOKS.indexOf(b.book));
    return { total: ranked.length, candidates: ranked.slice(opts.offset, opts.offset + opts.limit) };
};

// ---------------------------------------------------------------------------
// Einfache Mengenbegrenzung pro IP (pro warmer Instanz, best effort)
// ---------------------------------------------------------------------------
const hits = new Map<string, number[]>();
const rateLimited = (ip: string, maxPerMinute = 40): boolean => {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter(t => now - t < 60_000);
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    return list.length > maxPerMinute;
};

const snippet = (text: string, max = 700) => (text.length > max ? text.slice(0, max) + '…' : text);

export default async (req: Request, context: { ip?: string }) => {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    if (rateLimited(context?.ip ?? 'unknown')) {
        return Response.json({ error: 'Çok fazla istek. Lütfen bir dakika sonra tekrar deneyin.' }, { status: 429 });
    }
    let body: any;
    try { body = await req.json(); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }

    const keywords: string[] = Array.isArray(body?.keywords)
        ? body.keywords.filter((k: unknown) => typeof k === 'string').slice(0, 30).map((k: string) => k.slice(0, 60))
        : [];
    if (keywords.length === 0) return Response.json({ error: '"keywords" zorunludur.' }, { status: 400 });

    const limit = Math.min(Math.max(Number(body?.limit) || 30, 1), 50);
    const offset = Math.min(Math.max(Number(body?.offset) || 0, 0), 500);
    const excludeIds = new Set<string>(Array.isArray(body?.excludeIds) ? body.excludeIds.slice(0, 300) : []);

    try {
        const index = await loadIndex();
        const { total, candidates } = search(index, keywords, { limit, offset, excludeIds, includeWeak: !!body?.includeWeak });
        return Response.json({
            total,
            candidates: candidates.map(c => ({ ...c, en: snippet(c.en), tr: snippet(c.tr) })),
        }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
        console.error('[hadith-search] failed', err);
        return Response.json({ error: 'Hadis veri tabanına şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.' }, { status: 503 });
    }
};
