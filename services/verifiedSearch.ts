// Ablauf für zuverlässige Antworten:
// 1. KI macht aus der Frage Suchbegriffe (und bei Fıkıh: passende Ayet-Stellen).
// 2. Echte Datenbanken liefern Hadis-Kandidaten bzw. Ayet-Texte.
// 3. KI wählt nur aus diesen Kandidaten aus (und schreibt bei Fıkıh eine Erklärung,
//    die sich auf die Belege bezieht). Hadis- und Ayet-Texte schreibt die KI nie.

import { getGeminiClient, getGeminiModel } from './geminiClient';
import { Type } from './schemaType';
import {
    searchHadithCandidates, fetchVerifiedHadith, fetchVerifiedAyah, settleAll, parseAyahRef, fetchFiqhSources,
    HADITH_BOOKS, type HadithCandidate, type EncyclopediaArticle,
} from './hadithService';
import type { VerifiedHadith, VerifiedAyah, FiqhResponse, MadhabPosition } from '../types';

const ai = getGeminiClient();

export const parseJsonLoose = <T>(text: string): T => {
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
    try { return JSON.parse(cleaned) as T; } catch { /* weiter unten */ }
    const match = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (!match) throw new Error('Yapay zekâ geçerli bir cevap döndürmedi.');
    return JSON.parse(match[0]) as T;
};

const generateJson = async <T>(contents: string, schema: object, opts: { system?: string; maxTokens?: number; temperature?: number } = {}): Promise<T> => {
    const response = await ai.models.generateContent({
        model: await getGeminiModel(),
        contents,
        config: {
            ...(opts.system ? { systemInstruction: opts.system } : {}),
            responseMimeType: 'application/json',
            responseSchema: schema,
            temperature: opts.temperature ?? 0.2,
            maxOutputTokens: opts.maxTokens ?? 1500,
        },
    });
    if (!response.text?.trim()) throw new Error('Yapay zekâ boş cevap döndürdü.');
    return parseJsonLoose<T>(response.text);
};

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max) + '…' : text);

// ---------------------------------------------------------------------------
// 1. Suchplan
// ---------------------------------------------------------------------------
interface SearchPlan { keywords: string[]; quranRefs?: string[]; tdvTerms?: string[] }

const planSearch = async (question: string, withQuran: boolean): Promise<SearchPlan> => {
    const properties: Record<string, object> = {
        keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
    };
    if (withQuran) {
        properties.quranRefs = { type: Type.ARRAY, items: { type: Type.STRING } };
        properties.tdvTerms = { type: Type.ARRAY, items: { type: Type.STRING } };
    }

    const prompt = `Bir hadis veri tabanında (İngilizce ve Türkçe hadis metinleri) arama yapacağız.
Kullanıcının sorusu: "${question}"

Görev:
- "keywords": Konuyu en iyi yakalayan 6-12 arama kelimesi üret. Hem İngilizce (hadis çevirilerinde geçen kelimeler, örn: prayer, fasting, traveler, intention) hem Türkçe kök kelimeler (örn: namaz, oruç, yolcu, niyet) olsun. Tek kelimeler kullan, cümle kurma. İsim (kişi adı) kullanma.${withQuran ? `
- "quranRefs": Bu soruyla DOĞRUDAN ilgili, emin olduğun en fazla 4 ayeti SADECE RAKAMLA "sure:ayet" biçiminde yaz (örn: "2:183", "4:101"; sure adı yazma). Emin değilsen boş bırak. Ayet metni yazma.
- "tdvTerms": TDV İslâm Ansiklopedisi'nde bu konunun fıkhî hükümlerini anlatan 1-3 madde başlığı (tek kelime ya da kısa terim, Türkçe, örn: "sefer", "abdest", "zekât", "teyemmüm", "nikâh", "savm"). En uygun olanı başa yaz.` : ''}`;

    const plan = await generateJson<SearchPlan>(prompt, { type: Type.OBJECT, properties, required: ['keywords'] }, { maxTokens: 1024, temperature: 0.1 });
    const keywords = (plan.keywords ?? []).filter(k => typeof k === 'string' && k.trim()).slice(0, 14);
    // Sicherheitsnetz: Wörter der Frage selbst immer mitsuchen.
    const fromQuestion = question.split(/\s+/).filter(w => w.length >= 4).slice(0, 6);
    return {
        keywords: [...new Set([...keywords, ...fromQuestion])],
        quranRefs: (plan.quranRefs ?? []).filter(r => parseAyahRef(r)).slice(0, 4),
        tdvTerms: (plan.tdvTerms ?? []).filter(t => typeof t === 'string' && t.trim()).slice(0, 3),
    };
};

// ---------------------------------------------------------------------------
// 2. Auswahl aus echten Kandidaten
// ---------------------------------------------------------------------------
const formatCandidate = (c: HadithCandidate, label: string) =>
    `[${label}] ${HADITH_BOOKS[c.book]?.short ?? c.book} ${c.arabicNumber} (${c.gradeClass})\nTR: ${clip(c.tr || '-', 450)}\nEN: ${clip(c.en || '-', c.tr ? 200 : 450)}`;

interface Selection { selected: { id: string; note: string }[] }

const selectHadiths = async (question: string, candidates: HadithCandidate[], max: number): Promise<Selection['selected']> => {
    const labelled = candidates.map((c, i) => ({ label: `H${i + 1}`, c }));
    const prompt = `Kullanıcının hadis araması: "${question}"

Aşağıda GERÇEK bir hadis veri tabanından gelen adaylar var. Görevin, soruyla GERÇEKTEN ve DOĞRUDAN ilgili olanları seçmek.
Kurallar:
- En fazla ${max} hadis seç, en ilgiliden başla.
- Sadece listede olan etiketleri kullan (örn: "H3"). Asla yeni hadis veya etiket uydurma.
- Aynı hadisin tekrarlarını (aynı anlam, farklı kitap) en fazla bir kez seç.
- Her seçim için "note": Bu hadisin soruyla neden ilgili olduğunu anlatan TEK kısa Türkçe cümle.
- Hiçbiri ilgili değilse boş liste döndür.

ADAYLAR:
${labelled.map(({ label, c }) => formatCandidate(c, label)).join('\n\n')}`;

    const result = await generateJson<Selection>(prompt, {
        type: Type.OBJECT,
        properties: {
            selected: {
                type: Type.ARRAY,
                items: { type: Type.OBJECT, properties: { id: { type: Type.STRING }, note: { type: Type.STRING } }, required: ['id', 'note'] },
            },
        },
        required: ['selected'],
    }, { maxTokens: 2048 });

    const byLabel = new Map(labelled.map(({ label, c }) => [label.toUpperCase(), c]));
    const seen = new Set<string>();
    const out: Selection['selected'] = [];
    for (const s of result.selected ?? []) {
        const c = byLabel.get(String(s.id).trim().toUpperCase().replace(/[[\]]/g, ''));
        if (!c || seen.has(c.id)) continue; // erfundene oder doppelte Kennungen verwerfen
        seen.add(c.id);
        out.push({ id: c.id, note: String(s.note ?? '').slice(0, 300) });
        if (out.length >= max) break;
    }
    return out;
};

// ---------------------------------------------------------------------------
// Hadis Ara
// ---------------------------------------------------------------------------
export interface HadithSearchResult {
    hadiths: VerifiedHadith[];
    keywords: string[];
    shownIds: string[];
    hasMore: boolean;
    emptyReason?: string;
}

export const findVerifiedHadiths = async (
    question: string,
    previous?: { keywords: string[]; shownIds: string[] }
): Promise<HadithSearchResult> => {
    const keywords = previous?.keywords?.length ? previous.keywords : (await planSearch(question, false)).keywords;
    const excludeIds = previous?.shownIds ?? [];
    const { total, candidates } = await searchHadithCandidates(keywords, { limit: 30, excludeIds });

    if (candidates.length === 0) {
        return { hadiths: [], keywords, shownIds: excludeIds, hasMore: false, emptyReason: 'Veri tabanında bu konuyla eşleşen hadis bulunamadı. Farklı kelimelerle aramayı deneyin.' };
    }

    const selection = await selectHadiths(question, candidates, 6);
    const candidateById = new Map(candidates.map(c => [c.id, c]));
    const hadiths = await settleAll(selection.map(s => fetchVerifiedHadith(candidateById.get(s.id)!, s.note)));

    // Auch nicht gewählte Kandidaten dieser Runde ausschließen, damit "Daha fazla" Neues bringt.
    const shownIds = [...excludeIds, ...candidates.map(c => c.id)];
    return {
        hadiths,
        keywords,
        shownIds,
        hasMore: total > candidates.length,
        emptyReason: hadiths.length === 0 ? 'Bulunan hadisler arasında soruyla doğrudan ilgili olan çıkmadı. Daha fazla aday için "Daha Fazla Göster"e basabilir veya soruyu farklı ifade edebilirsiniz.' : undefined,
    };
};

// ---------------------------------------------------------------------------
// Fıkıh
// ---------------------------------------------------------------------------
interface FiqhDraft {
    summary: string;
    madhahibPositions: { madhab: string; position: string; sourceBook?: string; sourceLabel?: string; foundInSource?: boolean }[];
    usedHadiths: string[];
    usedAyahs: string[];
    evidenceNote?: string;
}

const FIQH_SYSTEM = `Sen dört Sünni mezhebi (Hanefi, Şafii, Maliki, Hanbeli) iyi bilen, dikkatli ve dürüst bir fıkıh hocasısın.
Çok önemli kurallar:
- Delil olarak SADECE sana verilen ayet (A1, A2, ...) ve hadisleri (H1, H2, ...) kullan. Başka ayet veya hadis metni YAZMA, uydurma.
- Özette bir delile dayandığında köşeli parantezle etiketini yaz, örn: "Yolcu oruç tutmayabilir [A1] [H2]."
- Verilen deliller soruyu cevaplamaya yetmiyorsa bunu açıkça söyle ve "evidenceNote" alanında belirt.
- Mezhep görüşlerinde emin olmadığın yerde "Bu konuda net bilgi verilemiyor" yaz; tahmin etme.
- MEZHEP GÖRÜŞLERİ: Sana "KAYNAK METİNLER" (T1, T2, … TDV İslâm Ansiklopedisi) verildiyse, her mezhebin görüşünü SADECE bu metinlerde yazanlara dayanarak özetle; pratik ayrıntıları (mesafe, süre, miktar, nisap) metinde geçtiği kadarıyla ver. "sourceLabel" alanına dayandığın metnin etiketini yaz (örn: "T1") ve "foundInSource": true yap. O mezhebin görüşü metinlerde açıkça geçmiyorsa "foundInSource": false yap ve "position" alanına sadece "Kaynak metinde bu mezhebin görüşü geçmiyor." yaz; kendi bilginden ekleme.
- Hiç KAYNAK METİN verilmediyse, mezhep görüşlerini bilinen yaygın görüşe göre kısaca yaz, "foundInSource": false bırak.
- Cilt veya sayfa numarası YAZMA. "sourceBook" alanına sadece mezhebin temel eserinin adını yaz (örn: "el-Hidâye", "el-Mecmû'", "el-Mudevvene", "el-Muğnî"), emin değilsen boş bırak.
- Cevap Türkçe, sade ve anlaşılır olsun.
ÖZEL KURAL: Soru bir şartlar/farzlar listesi istiyorsa (örn: namazın şartları), özeti kısa bir giriş + numaralı liste olarak yaz; her maddenin başlığını **kalın** yap ve altında açıkla.`;

export const answerFiqhQuestion = async (question: string): Promise<FiqhResponse> => {
    const plan = await planSearch(question, true);

    const [hadithResult, ayahs, articles] = await Promise.all([
        searchHadithCandidates(plan.keywords, { limit: 14 }).catch(() => ({ total: 0, candidates: [] as HadithCandidate[] })),
        settleAll((plan.quranRefs ?? []).map(ref => fetchVerifiedAyah(ref))),
        fetchFiqhSources(plan.tdvTerms ?? [], [question, ...plan.keywords]).catch(() => [] as EncyclopediaArticle[]),
    ]);
    const articleLabels = articles.map((a, i) => ({ label: `T${i + 1}`, a }));
    const candidates = hadithResult.candidates;

    const ayahLabels = ayahs.map((a, i) => ({ label: `A${i + 1}`, a }));
    const hadithLabels = candidates.map((c, i) => ({ label: `H${i + 1}`, c }));

    const evidenceText = [
        ayahLabels.length ? 'AYETLER (Diyanet meali):\n' + ayahLabels.map(({ label, a }) => `[${label}] ${a.surahName} ${a.ref}: ${clip(a.turkishText, 600)}`).join('\n') : 'AYETLER: (yok)',
        hadithLabels.length ? 'HADİSLER (veri tabanından):\n' + hadithLabels.map(({ label, c }) => formatCandidate(c, label)).join('\n\n') : 'HADİSLER: (yok)',
        articleLabels.length
            ? 'KAYNAK METİNLER (TDV İslâm Ansiklopedisi, mezhep görüşleri için):\n' + articleLabels.map(({ label, a }) => `[${label}] "${a.title}" maddesi:\n${a.passages.join('\n')}`).join('\n\n')
            : 'KAYNAK METİNLER: (yok)',
    ].join('\n\n');

    const draft = await generateJson<FiqhDraft>(`Soru: "${question}"\n\n${evidenceText}`, {
        type: Type.OBJECT,
        properties: {
            summary: { type: Type.STRING },
            madhahibPositions: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        madhab: { type: Type.STRING }, position: { type: Type.STRING }, sourceBook: { type: Type.STRING },
                        sourceLabel: { type: Type.STRING }, foundInSource: { type: Type.BOOLEAN },
                    },
                    required: ['madhab', 'position'],
                },
            },
            usedHadiths: { type: Type.ARRAY, items: { type: Type.STRING } },
            usedAyahs: { type: Type.ARRAY, items: { type: Type.STRING } },
            evidenceNote: { type: Type.STRING },
        },
        required: ['summary', 'madhahibPositions', 'usedHadiths', 'usedAyahs'],
    }, { system: FIQH_SYSTEM, maxTokens: 6000, temperature: 0.3 });

    // Nur echte, tatsächlich vorhandene Belege übernehmen; Reihenfolge = Reihenfolge im Text.
    const normalizeLabel = (l: string) => String(l).trim().toUpperCase().replace(/[[\]]/g, '');
    const mentioned = (draft.summary.match(/\[(?:[AH]\d+)\]/gi) ?? []).map(normalizeLabel);
    const order = [...new Set([...mentioned, ...(draft.usedAyahs ?? []).map(normalizeLabel), ...(draft.usedHadiths ?? []).map(normalizeLabel)])];

    const ayahByLabel = new Map(ayahLabels.map(x => [x.label, x.a]));
    const hadithByLabel = new Map(hadithLabels.map(x => [x.label, x.c]));

    const chosenAyahs: { old: string; a: VerifiedAyah }[] = [];
    const chosenHadiths: { old: string; c: HadithCandidate }[] = [];
    for (const label of order) {
        if (ayahByLabel.has(label) && chosenAyahs.length < 5) chosenAyahs.push({ old: label, a: ayahByLabel.get(label)! });
        if (hadithByLabel.has(label) && chosenHadiths.length < 5) chosenHadiths.push({ old: label, c: hadithByLabel.get(label)! });
    }

    const loadedHadiths = await Promise.all(chosenHadiths.map(({ c }) => fetchVerifiedHadith(c).catch(() => null)));

    // Etiketen im Text auf die endgültige Nummerierung umschreiben; unbekannte entfernen.
    const relabel = new Map<string, string>();
    chosenAyahs.forEach(({ old }, i) => relabel.set(old, `A${i + 1}`));
    let hIndex = 0;
    const finalHadiths: VerifiedHadith[] = [];
    chosenHadiths.forEach(({ old }, i) => {
        const h = loadedHadiths[i];
        if (h) { hIndex += 1; relabel.set(old, `H${hIndex}`); finalHadiths.push(h); }
    });
    const summary = draft.summary.replace(/\s?\[([AH]\d+)\]/gi, (_m, l: string) => {
        const mapped = relabel.get(normalizeLabel(l));
        return mapped ? ` [${mapped}]` : '';
    });

    // Mezhep-Ansicht gilt nur als belegt, wenn das genannte Quellstück existiert und
    // der Mezhep darin tatsächlich vorkommt (Schutz gegen erfundene Zuordnungen).
    const articleByLabel = new Map(articleLabels.map(x => [x.label, x.a]));
    const madhabStem = (m: string) => {
        const f = m.toLocaleLowerCase('tr');
        if (f.includes('hanef')) return /Hanef[iî]/;
        if (f.includes('şafi') || f.includes('şâfi') || f.includes('safi')) return /[ŞS][aâ]fi[iî]/;
        if (f.includes('malik') || f.includes('mâlik')) return /M[aâ]lik[iî]/;
        if (f.includes('hanbel')) return /Hanbel[iî]/;
        return null;
    };
    const madhahibPositions: MadhabPosition[] = (draft.madhahibPositions ?? []).slice(0, 4).map(p => {
        const article = p.sourceLabel ? articleByLabel.get(normalizeLabel(p.sourceLabel)) : undefined;
        const stem = madhabStem(p.madhab);
        const backed = !!(p.foundInSource && article && stem && stem.test(article.passages.join(' ')));
        const notInSource = articleLabels.length > 0 && !backed;
        return {
            madhab: p.madhab,
            position: notInSource && p.foundInSource === false ? 'Kaynak metinde bu mezhebin görüşü geçmiyor.' : p.position,
            source: { bookTitle: p.sourceBook?.trim() || '' },
            ...(backed && article ? { verifiedSource: { title: article.title, url: article.url, author: article.author } } : {}),
            ...(notInSource ? { notInSource: true } : {}),
        };
    });

    return {
        summary,
        madhahibPositions,
        verified: true,
        quranEvidence: chosenAyahs.map(({ a }) => a),
        hadithEvidence: finalHadiths,
        evidenceNote: draft.evidenceNote?.trim() || undefined,
        encyclopediaSources: articles.map(a => ({ title: a.title, url: a.url, author: a.author })),
    };
};
