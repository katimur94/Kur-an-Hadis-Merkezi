// Geprüfte Hadise und Ayetler: Texte kommen ausschließlich aus echten Datenquellen
// (fawazahmed0/hadith-api auf jsDelivr, alquran.cloud). Die KI wählt nur aus.

import type { VerifiedHadith, VerifiedAyah, HadithGradeClass } from '../types';

const HADITH_CDN = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions';
const SEARCH_ENDPOINT = '/.netlify/functions/hadith-search';
const QURAN_API = 'https://api.alquran.cloud/v1';

export type HadithBookKey = 'bukhari' | 'muslim' | 'abudawud' | 'tirmidhi' | 'nasai' | 'ibnmajah' | 'malik' | 'nawawi' | 'qudsi';

export const HADITH_BOOKS: Record<HadithBookKey, { name: string; short: string }> = {
    bukhari: { name: 'Sahîh-i Buhârî', short: 'Buhârî' },
    muslim: { name: 'Sahîh-i Müslim', short: 'Müslim' },
    abudawud: { name: 'Sünen-i Ebû Dâvûd', short: 'Ebû Dâvûd' },
    tirmidhi: { name: 'Sünen-i Tirmizî', short: 'Tirmizî' },
    nasai: { name: 'Sünen-i Nesâî', short: 'Nesâî' },
    ibnmajah: { name: 'Sünen-i İbn Mâce', short: 'İbn Mâce' },
    malik: { name: 'Muvatta (İmam Mâlik)', short: 'Muvatta' },
    nawawi: { name: 'Nevevî, Kırk Hadis', short: 'Nevevî 40' },
    qudsi: { name: 'Kırk Kudsî Hadis', short: 'Kudsî 40' },
};

export const isHadithBook = (key: string): key is HadithBookKey => key in HADITH_BOOKS;

export interface HadithCandidate {
    id: string;
    book: HadithBookKey;
    hadithNumber: number;
    arabicNumber: string;
    reference?: { book: number; hadith: number };
    en: string;
    tr: string;
    grades: { name: string; grade: string }[];
    gradeClass: HadithGradeClass;
    score: number;
}

// ---------------------------------------------------------------------------
// Bewertungen (Sıhhat)
// ---------------------------------------------------------------------------
export const GRADE_LABELS: Record<HadithGradeClass, { label: string; tone: 'good' | 'ok' | 'warn' | 'bad' | 'neutral' }> = {
    sahih: { label: 'Sahih', tone: 'good' },
    hasan: { label: 'Hasen', tone: 'ok' },
    mauquf: { label: 'Mevkuf (sahâbî sözü)', tone: 'neutral' },
    daif: { label: 'Zayıf', tone: 'warn' },
    mawdu: { label: 'Mevzû (uydurma)', tone: 'bad' },
    unknown: { label: 'Derecesi belirtilmemiş', tone: 'neutral' },
};

const GRADE_WORDS: [RegExp, string][] = [
    [/hasan sahih/i, 'Hasen-Sahih'],
    [/sahih/i, 'Sahih'],
    [/hasan/i, 'Hasen'],
    [/da.?if|daeef|weak/i, 'Zayıf'],
    [/maudu|mawdu|fabricat/i, 'Mevzû'],
    [/mauquf|mawquf/i, 'Mevkuf'],
    [/munkar/i, 'Münker'],
    [/shadh/i, 'Şâz'],
];

/** "Sahih - Bukhari And Muslim" → "Sahih", für die Anzeige der einzelnen Hadis-Gelehrten-Urteile. */
export const translateGrade = (grade: string): string => {
    for (const [re, tr] of GRADE_WORDS) if (re.test(grade)) return tr;
    return grade;
};

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------
/** Muslim-Nummern wie "54.01" → "54a" (sunnah.com-Schreibweise). */
const toSunnahNumber = (arabicNumber: string): string => {
    const [main, frac] = arabicNumber.split('.');
    if (!frac) return main;
    const idx = parseInt(frac, 10);
    if (!idx || idx < 1 || idx > 26) return main;
    return main + String.fromCharCode(96 + idx);
};

export const sunnahUrl = (book: HadithBookKey, arabicNumber: string, reference?: { book: number; hadith: number }): string => {
    switch (book) {
        case 'nawawi': return `https://sunnah.com/nawawi40:${arabicNumber}`;
        case 'qudsi': return `https://sunnah.com/qudsi40:${arabicNumber}`;
        case 'malik':
            return reference ? `https://sunnah.com/malik/${reference.book}/${reference.hadith}` : 'https://sunnah.com/malik';
        case 'muslim': return `https://sunnah.com/muslim:${toSunnahNumber(arabicNumber)}`;
        default: return `https://sunnah.com/${book}:${arabicNumber.split('.')[0]}`;
    }
};

export const displayHadithNumber = (book: HadithBookKey, arabicNumber: string): string =>
    book === 'muslim' ? toSunnahNumber(arabicNumber) : arabicNumber.split('.')[0];

export const quranComUrl = (surah: number, ayah: number) => `https://quran.com/${surah}/${ayah}`;

export const diyanetSearchUrl = (question: string) =>
    `https://www.google.com/search?q=${encodeURIComponent(`site:kurul.diyanet.gov.tr ${question}`)}`;

// ---------------------------------------------------------------------------
// Kleiner Cache (Session), damit dieselben Hadise nicht mehrfach geladen werden
// ---------------------------------------------------------------------------
const memoryCache = new Map<string, unknown>();
const cached = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
    if (memoryCache.has(key)) return memoryCache.get(key) as T;
    try {
        const raw = sessionStorage.getItem(`vc:${key}`);
        if (raw) { const v = JSON.parse(raw) as T; memoryCache.set(key, v); return v; }
    } catch { /* ignore */ }
    const value = await loader();
    memoryCache.set(key, value);
    try { sessionStorage.setItem(`vc:${key}`, JSON.stringify(value)); } catch { /* Speicher voll: egal */ }
    return value;
};

const fetchWithTimeout = async (url: string, init?: RequestInit, ms = 20_000): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw new Error('Bağlantı zaman aşımına uğradı.');
        throw new Error('Veri kaynağına ulaşılamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
        clearTimeout(timer);
    }
};

// ---------------------------------------------------------------------------
// Suche (Server) und Einzel-Hadis (CDN)
// ---------------------------------------------------------------------------
export const searchHadithCandidates = async (
    keywords: string[],
    opts: { limit?: number; offset?: number; excludeIds?: string[] } = {}
): Promise<{ total: number; candidates: HadithCandidate[] }> => {
    // Der erste Aufruf einer kalten Server-Instanz lädt die Datenbank (einige Sekunden).
    const res = await fetchWithTimeout(SEARCH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords, limit: opts.limit ?? 30, offset: opts.offset ?? 0, excludeIds: opts.excludeIds ?? [] }),
    }, 45_000);
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `Hadis araması başarısız (HTTP ${res.status}).`);
    return { total: data.total ?? 0, candidates: (data.candidates ?? []) as HadithCandidate[] };
};

export interface EncyclopediaArticle { title: string; url: string; author?: string; passages: string[] }

/** Holt passende Abschnitte aus der TDV İslâm Ansiklopedisi (über unsere Netlify-Funktion). */
export const fetchFiqhSources = async (terms: string[], keywords: string[]): Promise<EncyclopediaArticle[]> => {
    if (!terms.length) return [];
    const res = await fetchWithTimeout('/.netlify/functions/fiqh-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ terms, keywords }),
    }, 20_000);
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `Kaynak araması başarısız (HTTP ${res.status}).`);
    return (data?.articles ?? []) as EncyclopediaArticle[];
};

interface SingleHadithFile {
    metadata: { name: string; section?: Record<string, string> };
    hadiths: { hadithnumber: number; arabicnumber?: number | string; text: string; grades?: { name: string; grade: string }[]; reference?: { book: number; hadith: number } }[];
}

const loadEdition = (edition: string, hadithNumber: number) =>
    cached<SingleHadithFile | null>(`h:${edition}:${hadithNumber}`, async () => {
        const res = await fetchWithTimeout(`${HADITH_CDN}/${edition}/${hadithNumber}.min.json`);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`Hadis yüklenemedi (HTTP ${res.status}).`);
        return res.json();
    });

/** Lädt Arabisch, Türkisch und Englisch eines Hadises direkt aus der Datenbank. */
/**
 * Manche türkischen Übersetzungen hängen Şerh (z. B. Fethu'l-Bârî) oder Tahric-Hinweise
 * direkt an den Hadistext. Wir trennen das ab, damit der Hadis selbst klar lesbar bleibt.
 */
const COMMENTARY_MARKERS = /(Fethu'?l[- ]?B[aâ]r[iî] A[cç][iı]klamas[iı]|Diğer tahric|A[cç][iı]klama:|İzah:|İzahı:|Şerh:|NOT:|Not:|Tuhfetu'?l[- ]E[sş]raf)/;
export const splitCommentary = (text: string): { main: string; commentary?: string } => {
    const m = text.match(COMMENTARY_MARKERS);
    if (!m || m.index === undefined || m.index < 40) return { main: text };
    return { main: text.slice(0, m.index).trim(), commentary: text.slice(m.index).trim() };
};

export const fetchVerifiedHadith = async (candidate: Pick<HadithCandidate, 'id' | 'book' | 'hadithNumber' | 'gradeClass'> & Partial<HadithCandidate>, note?: string): Promise<VerifiedHadith | null> => {
    const { book, hadithNumber } = candidate;
    const [ara, tur, eng] = await Promise.all([
        loadEdition(`ara-${book}`, hadithNumber),
        loadEdition(`tur-${book}`, hadithNumber).catch(() => null),
        loadEdition(`eng-${book}`, hadithNumber).catch(() => null),
    ]);
    const araHadith = ara?.hadiths?.[0];
    if (!araHadith || !araHadith.text?.trim()) return null;
    const turSplit = splitCommentary(tur?.hadiths?.[0]?.text?.trim() || '');
    const turText = turSplit.main;
    const engText = eng?.hadiths?.[0]?.text?.trim() || '';
    const grades = araHadith.grades?.length ? araHadith.grades : (eng?.hadiths?.[0]?.grades ?? candidate.grades ?? []);
    const arabicNumber = String(araHadith.arabicnumber ?? candidate.arabicNumber ?? hadithNumber);
    const reference = araHadith.reference ?? candidate.reference;
    const sectionName = ara?.metadata?.section ? Object.values(ara.metadata.section)[0] : undefined;

    return {
        id: candidate.id,
        book,
        bookName: HADITH_BOOKS[book].name,
        hadithNumber,
        displayNumber: displayHadithNumber(book, arabicNumber),
        arabicText: araHadith.text.trim(),
        turkishText: turText || undefined,
        turkishCommentary: turSplit.commentary,
        englishText: engText || undefined,
        grades,
        gradeClass: candidate.gradeClass,
        sectionName,
        url: sunnahUrl(book, arabicNumber, reference),
        note,
    };
};

// ---------------------------------------------------------------------------
// Ayetler
// ---------------------------------------------------------------------------
const AYAH_REF = /^(\d{1,3})\s*[:.,/ ]\s*(\d{1,3})$/;

const foldName = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i').replace(/^(al|el|an|en|at|et|as|es)[- ]/, '').replace(/[^a-z]/g, '');

/** Surennummer aus einem Namen ("Nisa", "Al-Baqarah", "Bakara"). */
const surahNumberFromName = (name: string): number | null => {
    const f = foldName(name);
    if (!f) return null;
    const idx = SURAH_NAMES_TR.findIndex(n => foldName(n) === f);
    return idx >= 0 ? idx + 1 : null;
};

export const parseAyahRef = (ref: string): { surah: number; ayah: number } | null => {
    const trimmed = ref.trim();
    let m = trimmed.match(AYAH_REF);
    if (!m) {
        // Die KI schreibt manchmal "Nisa:101" statt "4:101".
        const named = trimmed.match(/^(.+?)\s*[:/ ]\s*(\d{1,3})$/);
        const num = named ? surahNumberFromName(named[1]) : null;
        if (!named || !num) return null;
        m = [trimmed, String(num), named[2]] as unknown as RegExpMatchArray;
    }
    const surah = Number(m[1]); const ayah = Number(m[2]);
    if (surah < 1 || surah > 114 || ayah < 1 || ayah > 286) return null;
    return { surah, ayah };
};

/** Türkische Surennamen (Diyanet-Schreibweise), Index = Surennummer - 1. */
export const SURAH_NAMES_TR: string[] = [
    'Fâtiha',
    'Bakara',
    'Âl-i İmrân',
    'Nisâ',
    'Mâide',
    "En'âm",
    "A'râf",
    'Enfâl',
    'Tevbe',
    'Yûnus',
    'Hûd',
    'Yûsuf',
    "Ra'd",
    'İbrâhîm',
    'Hicr',
    'Nahl',
    'İsrâ',
    'Kehf',
    'Meryem',
    'Tâhâ',
    'Enbiyâ',
    'Hac',
    "Mü'minûn",
    'Nûr',
    'Furkân',
    'Şuarâ',
    'Neml',
    'Kasas',
    'Ankebût',
    'Rûm',
    'Lokmân',
    'Secde',
    'Ahzâb',
    "Sebe'",
    'Fâtır',
    'Yâsîn',
    'Sâffât',
    'Sâd',
    'Zümer',
    "Mü'min",
    'Fussilet',
    'Şûrâ',
    'Zuhruf',
    'Duhân',
    'Câsiye',
    'Ahkâf',
    'Muhammed',
    'Fetih',
    'Hucurât',
    'Kâf',
    'Zâriyât',
    'Tûr',
    'Necm',
    'Kamer',
    'Rahmân',
    'Vâkıa',
    'Hadîd',
    'Mücâdele',
    'Haşr',
    'Mümtehine',
    'Saff',
    'Cuma',
    'Münâfikûn',
    'Teğâbün',
    'Talâk',
    'Tahrîm',
    'Mülk',
    'Kalem',
    'Hâkka',
    'Meâric',
    'Nûh',
    'Cin',
    'Müzzemmil',
    'Müddessir',
    'Kıyâme',
    'İnsân',
    'Mürselât',
    "Nebe'",
    'Nâziât',
    'Abese',
    'Tekvîr',
    'İnfitâr',
    'Mutaffifîn',
    'İnşikâk',
    'Bürûc',
    'Târık',
    "A'lâ",
    'Gâşiye',
    'Fecr',
    'Beled',
    'Şems',
    'Leyl',
    'Duhâ',
    'İnşirâh',
    'Tîn',
    'Alak',
    'Kadir',
    'Beyyine',
    'Zilzâl',
    'Âdiyât',
    'Kâria',
    'Tekâsür',
    'Asr',
    'Hümeze',
    'Fîl',
    'Kureyş',
    'Mâûn',
    'Kevser',
    'Kâfirûn',
    'Nasr',
    'Tebbet',
    'İhlâs',
    'Felak',
    'Nâs',
];

/** Holt Arabisch (Uthmani) und Diyanet-Meal eines Ayets. null = existiert nicht. */
export const fetchVerifiedAyah = (ref: string, note?: string): Promise<VerifiedAyah | null> => {
    const parsed = parseAyahRef(ref);
    if (!parsed) return Promise.resolve(null);
    const key = `${parsed.surah}:${parsed.ayah}`;
    return cached<VerifiedAyah | null>(`a:${key}`, async () => {
        const res = await fetchWithTimeout(`${QURAN_API}/ayah/${key}/editions/quran-uthmani,tr.diyanet`);
        if (res.status === 404 || res.status === 400) return null;
        if (!res.ok) throw new Error(`Ayet yüklenemedi (HTTP ${res.status}).`);
        const json = await res.json();
        const [ar, tr] = json?.data ?? [];
        if (!ar?.text) return null;
        return {
            ref: key,
            surah: parsed.surah,
            ayah: parsed.ayah,
            surahName: SURAH_NAMES_TR[(ar.surah?.number ?? 0) - 1] ?? ar.surah?.englishName ?? '',
            surahArabicName: ar.surah?.name ?? '',
            arabicText: ar.text,
            turkishText: tr?.text ?? '',
            page: ar.page,
            globalNumber: ar.number,
            url: quranComUrl(parsed.surah, parsed.ayah),
        };
    }).then(a => (a ? { ...a, note } : null));
};

/** Mehrere Quellen parallel laden; einzelne Fehler fallen still heraus. */
export const settleAll = async <T>(promises: Promise<T | null>[]): Promise<T[]> => {
    const results = await Promise.allSettled(promises);
    return results.flatMap(r => (r.status === 'fulfilled' && r.value ? [r.value] : []));
};
