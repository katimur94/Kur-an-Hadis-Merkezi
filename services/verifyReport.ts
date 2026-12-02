// Prüft Ayet- und Hadis-Belege in KI-Berichten (İlmi Araştırma, Peygamberler):
// Ayetler werden über Sure/Ayet-Nummer aus der Kur'an-Datenbank neu geladen,
// Hadise werden durch Treffer aus der Hadis-Datenbank ersetzt.

import { fetchVerifiedAyah, settleAll } from './hadithService';
import { findVerifiedHadiths } from './verifiedSearch';
import { GRADE_LABELS } from './hadithService';

export interface AyahLike {
    referans?: string;
    arapca?: string;
    meal?: string;
    sure?: number;
    ayet?: number;
    url?: string;
    dogrulandi?: boolean;
}

export interface HadithLike {
    kaynak: string;
    arapca: string;
    turkce: string;
    rivayetEden?: string;
    url?: string;
    derece?: string;
    dogrulandi?: boolean;
}

/** Ersetzt Arabisch und Meal durch die Datenbanktexte. Nicht auffindbare Ayetler fallen weg. */
export const verifyAyahItems = async <T extends AyahLike>(items: T[] | undefined, max = 6): Promise<T[]> => {
    if (!items?.length) return [];
    const unique = new Map<string, T>();
    for (const item of items) {
        let ref: string | null = null;
        if (Number.isInteger(item.sure) && Number.isInteger(item.ayet)) ref = `${item.sure}:${item.ayet}`;
        else if (item.referans) {
            const m = item.referans.match(/(\d{1,3})\s*[:/]\s*(\d{1,3})/);
            if (m) ref = `${m[1]}:${m[2]}`;
        }
        if (ref && !unique.has(ref)) unique.set(ref, item);
        if (unique.size >= max) break;
    }
    const verified = await settleAll([...unique.entries()].map(async ([ref, item]) => {
        const a = await fetchVerifiedAyah(ref);
        if (!a) return null;
        return {
            ...item,
            referans: `${a.surahName} Sûresi, ${a.ayah}. Ayet (${a.ref})`,
            arapca: a.arabicText,
            meal: a.turkishText,
            url: a.url,
            dogrulandi: true,
        } as T;
    }));
    return verified;
};

/** Sucht passende echte Hadise für ein Thema (statt KI-geschriebener Hadise). */
export const findHadithItems = async (topic: string, keywords: string[] | undefined, max = 4): Promise<HadithLike[]> => {
    const cleanKeywords = (keywords ?? []).filter(k => typeof k === 'string' && k.trim()).slice(0, 14);
    const result = await findVerifiedHadiths(topic, cleanKeywords.length ? { keywords: cleanKeywords, shownIds: [] } : undefined);
    return result.hadiths.slice(0, max).map(h => ({
        kaynak: `${h.bookName}, No: ${h.displayNumber}`,
        arapca: h.arabicText,
        turkce: h.turkishText || h.englishText || '',
        rivayetEden: '',
        url: h.url,
        derece: GRADE_LABELS[h.gradeClass]?.label,
        dogrulandi: true,
    }));
};

/**
 * Sprachmodelle geraten bei langen Texten manchmal in eine Schleife und wiederholen
 * denselben Gedanken dutzendfach. Entfernt doppelte Sätze und kürzt überlange Texte
 * an einer Satzgrenze. Wirkt rekursiv auf alle Texte eines Objekts.
 */
export const tidyGeneratedText = (text: string, maxChars = 1600): string => {
    const sentences = text.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) ?? [text];
    const seen = new Set<string>();
    const starts = new Map<string, number>();
    let out = '';
    for (const s of sentences) {
        const key = s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').slice(0, 8).join(' ');
        if (key && seen.has(key)) continue;
        seen.add(key);
        // Schleifen wie "Sabır, … Sabır, … Sabır, …": dasselbe Anfangswort zu oft hintereinander.
        const first = key.split(' ')[0] ?? '';
        if (first.length >= 4) {
            const n = (starts.get(first) ?? 0) + 1;
            starts.set(first, n);
            if (n > 4) continue;
        }
        if (out.length + s.length > maxChars && out.length > 0) break;
        out += s;
    }
    return out.trim();
};

export const tidyGeneratedObject = <T>(value: T, maxChars = 1600): T => {
    if (typeof value === 'string') return tidyGeneratedText(value, maxChars) as unknown as T;
    if (Array.isArray(value)) return value.map(v => tidyGeneratedObject(v, maxChars)) as unknown as T;
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, tidyGeneratedObject(v, maxChars)])) as T;
    }
    return value;
};
