// Holt passende Abschnitte aus der TDV İslâm Ansiklopedisi (islamansiklopedisi.org.tr),
// damit die KI die Mezhep-Ansichten nur aus einer echten, seriösen Quelle zusammenfasst
// und jede Ansicht mit einem Link auf den Artikel belegt werden kann.
//
// POST /.netlify/functions/fiqh-sources
//   { terms: string[], keywords?: string[] }
//   → { articles: { title, url, author?, passages: string[] }[] }
//
// terms    = mögliche Artikel-Titel (z. B. "sefer", "abdest", "zekât")
// keywords = Wörter der Frage, um die passenden Abschnitte im Artikel zu finden

const BASE = 'https://islamansiklopedisi.org.tr';
const UA = 'DijitalMedrese/1.0 (+https://kuranvehadiskati.netlify.app)';
const MAX_ARTICLES = 2;
const MAX_CHARS_PER_ARTICLE = 4500;

const MADHAB_RE = /Hanef[iî]|[ŞS][aâ]fi[iî]|M[aâ]lik[iî]|Hanbel[iî]/g;

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------
const decodeEntities = (s: string) => s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));

const stripTags = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

export const fold = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const cache = new Map<string, { at: number; value: unknown }>();
const CACHE_MS = 6 * 60 * 60 * 1000;
const cached = async <T,>(key: string, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
    const value = await load();
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    return value;
};

const fetchText = async (url: string, timeoutMs = 6000): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr' }, signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.text();
    } finally {
        clearTimeout(timer);
    }
};

// ---------------------------------------------------------------------------
// 1. Artikel finden (Titelsuche)
// ---------------------------------------------------------------------------
interface TitleHit { slug: string; title: string; desc: string }

export const parseTitleSearch = (html: string): TitleHit[] => {
    const hits: TitleHit[] = [];
    const re = /<div class="madde_liste_satir"[\s\S]*?<a href=["']?\/([a-z0-9-]+)["']?>([\s\S]*?)<\/a>([\s\S]*?)<\/div>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
        const desc = stripTags(m[3]);
        hits.push({ slug: m[1], title: stripTags(m[2]).replace(/[؀-ۿ]+/g, '').trim(), desc });
    }
    return hits;
};

/** Wählt aus den Treffern den Fıkıh-Artikel zum Begriff. */
export const pickFiqhArticle = (term: string, hits: TitleHit[]): TitleHit | null => {
    const t = fold(term);
    const candidates = hits.filter(h => !/^bk\./i.test(h.desc));
    const scored = candidates.map(h => {
        const title = fold(h.title);
        let score = 0;
        if (title === t) score += 6;
        else if (title.startsWith(t)) score += 3;
        else if (title.includes(t)) score += 1;
        if (/f[iı]k[iı]h|fıkh|fikh|ibadet|namaz|oruç|zek[aâ]t|hac/i.test(h.desc) || h.slug.endsWith('--fikih')) score += 4;
        return { h, score };
    }).filter(x => x.score >= 4).sort((a, b) => b.score - a.score);
    return scored[0]?.h ?? null;
};

const findArticle = (term: string) => cached(`t:${fold(term)}`, async () => {
    const html = await fetchText(`${BASE}/arama/?q=${encodeURIComponent(term)}&p=m`);
    return pickFiqhArticle(term, parseTitleSearch(html));
});

// ---------------------------------------------------------------------------
// 2. Artikel laden und passende Abschnitte wählen
// ---------------------------------------------------------------------------
interface Article { title: string; url: string; author?: string; paragraphs: string[] }

export const parseArticle = (html: string): { author?: string; paragraphs: string[] } => {
    const start = html.indexOf('<div class="m-content"');
    if (start < 0) return { paragraphs: [] };
    let body = html.slice(start);
    const bibl = body.indexOf('BİBLİYOGRAFYA');
    if (bibl > 0) body = body.slice(0, bibl);
    const paragraphs = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
        .map(m => stripTags(m[1]))
        .filter(p => p.length > 120);
    const authorMatch = html.match(/class="part-authors"[\s\S]*?<b>([^<]+)<\/b>/);
    return { author: authorMatch ? stripTags(authorMatch[1]) : undefined, paragraphs };
};

const loadArticle = (slug: string, title: string) => cached(`a:${slug}`, async (): Promise<Article> => {
    const html = await fetchText(`${BASE}/${slug}`);
    const { author, paragraphs } = parseArticle(html);
    return { title, url: `${BASE}/${slug}`, author, paragraphs };
});

/** Lange Absätze in Stücke von ca. 900 Zeichen an Satzgrenzen teilen. */
const chunk = (p: string, size = 900): string[] => {
    if (p.length <= size) return [p];
    const sentences = p.match(/[^.!?]+[.!?]+\s*/g) ?? [p];
    const out: string[] = [];
    let cur = '';
    for (const s of sentences) {
        if (cur.length + s.length > size && cur) { out.push(cur.trim()); cur = ''; }
        cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
};

export const selectPassages = (paragraphs: string[], keywords: string[], maxChars = MAX_CHARS_PER_ARTICLE): string[] => {
    const stems = [...new Set(keywords.map(k => fold(k)).flatMap(k => k.split(' ')).filter(w => w.length >= 4).map(w => w.slice(0, 5)))];
    const chunks = paragraphs.flatMap(p => chunk(p)).map((text, index) => {
        const folded = fold(text);
        const madhabs = new Set((text.match(MADHAB_RE) ?? []).map(m => fold(m).slice(0, 4))).size;
        const hits = stems.filter(s => folded.includes(s)).length;
        return { text, index, score: madhabs * 3 + hits * 2 };
    });
    const picked: typeof chunks = [];
    let total = 0;
    for (const c of [...chunks].sort((a, b) => b.score - a.score)) {
        if (c.score <= 0) break;
        if (total + c.text.length > maxChars) continue;
        picked.push(c);
        total += c.text.length;
    }
    return picked.sort((a, b) => a.index - b.index).map(c => c.text);
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
const hits = new Map<string, number[]>();
const rateLimited = (ip: string) => {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter(t => now - t < 60_000);
    list.push(now);
    hits.set(ip, list);
    return list.length > 20;
};

export default async (req: Request, context: { ip?: string }) => {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    if (rateLimited(context?.ip ?? 'unknown')) {
        return Response.json({ error: 'Çok fazla istek. Lütfen bir dakika sonra tekrar deneyin.' }, { status: 429 });
    }
    let body: any;
    try { body = await req.json(); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }
    const terms: string[] = (Array.isArray(body?.terms) ? body.terms : [])
        .filter((t: unknown) => typeof t === 'string' && t.trim()).slice(0, 3).map((t: string) => t.trim().slice(0, 40));
    const keywords: string[] = (Array.isArray(body?.keywords) ? body.keywords : [])
        .filter((t: unknown) => typeof t === 'string').slice(0, 20).map((t: string) => t.slice(0, 40));
    if (!terms.length) return Response.json({ articles: [] });

    const problems: string[] = [];
    const found = await Promise.all(terms.map(t => findArticle(t).catch((err) => { problems.push(`search ${t}: ${err?.message ?? err}`); return null; })));
    if (found.every(f => !f)) console.warn('[fiqh-sources] no article', terms, problems);
    const unique = [...new Map(found.filter((h): h is TitleHit => !!h).map(h => [h.slug, h])).values()].slice(0, MAX_ARTICLES);
    const articles = await Promise.all(unique.map(h => loadArticle(h.slug, h.title).catch((err) => { problems.push(`article ${h.slug}: ${err?.message ?? err}`); return null; })));

    const result = articles
        .filter((a): a is Article => !!a && a.paragraphs.length > 0)
        .map(a => ({ title: a.title, url: a.url, author: a.author, passages: selectPassages(a.paragraphs, [...keywords, ...terms]) }))
        .filter(a => a.passages.length > 0);

    return Response.json({ articles: result, ...(body?.debug ? { problems, picked: unique.map(u => u.slug) } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
};
