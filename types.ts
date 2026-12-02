// --- Quran Reader & General API Types ---

export interface SurahSummary {
    number: number;
    name: string;
    englishName: string;
    revelationType: string;
    numberOfAyahs: number;
}

export interface Reciter {
    id: string;
    name: string;
}

export interface SurahInfo {
  number: number;
  name: string;
  englishName: string;
  revelationType: string;
}

export interface CombinedAyah {
    numberInSurah: number;
    arabicText: string;
    turkishText: string;
    audio?: string;
    number: number;
    juz: number;
    page: number;
    surah: SurahInfo;
}

export interface PlaylistItem {
    ayahNumber: number;
    audioUrl: string;
    pageNumber: number;
}


// --- Hadith Search Types ---

export interface SourceInfo {
    book: string;
    chapter: string;
    hadithNumber: string;
    volume?: string;
    pageNumber?: string;
}

export interface HadithResult {
    arabicText: string;
    turkishText: string;
    narrator: string;
    source: SourceInfo;
}

export type HadithGradeClass = 'sahih' | 'hasan' | 'daif' | 'mawdu' | 'mauquf' | 'unknown';

/** Ein Hadis, dessen Text direkt aus der Hadis-Datenbank stammt (nicht von der KI geschrieben). */
export interface VerifiedHadith {
    id: string;              // "bukhari:52"
    book: string;            // Schlüssel der Sammlung
    bookName: string;        // "Sahîh-i Buhârî"
    hadithNumber: number;    // Nummer im Datensatz
    displayNumber: string;   // Nummer, wie sie in Büchern/sunnah.com steht
    arabicText: string;
    turkishText?: string;
    /** Erläuterung/Şerh, die in der Übersetzungsdatei an den Hadis angehängt ist. */
    turkishCommentary?: string;
    englishText?: string;
    grades: { name: string; grade: string }[];
    gradeClass: HadithGradeClass;
    sectionName?: string;
    url: string;             // sunnah.com
    note?: string;           // KI: warum dieser Hadis zur Frage passt
}

/** Ein Ayet, dessen Text direkt aus der Kur'an-Datenbank stammt. */
export interface VerifiedAyah {
    ref: string;             // "2:183"
    surah: number;
    ayah: number;
    surahName: string;
    surahArabicName: string;
    arabicText: string;
    turkishText: string;     // Diyanet meali
    page?: number;
    globalNumber?: number;
    url: string;
    note?: string;
}

export interface AIHadithResponse {
    /** Alte, von der KI geschriebene Hadise (nur noch in alten Verlaufseinträgen). */
    hadiths?: HadithResult[];
    /** Neue, aus der Datenbank geprüfte Hadise. */
    verifiedHadiths?: VerifiedHadith[];
    hasMore: boolean;
    /** Suchbegriffe, mit denen "Daha fazla" weitersucht. */
    keywords?: string[];
    shownIds?: string[];
    emptyReason?: string;
}

export interface FiqhSourceInfo {
    bookTitle: string;
    author?: string;
    volume?: string;
    pageNumber?: string;
}

export interface ImamCommentary {
    imamName: string;
    commentary: string;
    source: FiqhSourceInfo;
}


// --- Quran Recitation Checker Types ---

export interface WordAnalysisResult {
    wordIndex: number;
    word: string;
    errorType: string;
    explanation: string;
    ruleInfo: string;
}

export type PageAnalysis = WordAnalysisResult[];


// --- Fiqh Chat Types ---

export interface MadhabPosition {
    madhab: string;
    position: string;
    source: FiqhSourceInfo;
    /** Gesetzt, wenn die Ansicht aus einem echten Quelltext (TDV İslâm Ansiklopedisi) zusammengefasst wurde. */
    verifiedSource?: EncyclopediaSource;
    /** true = Quelle geladen, aber dieser Mezhep kommt darin nicht vor. */
    notInSource?: boolean;
}

export interface EncyclopediaSource {
    title: string;
    url: string;
    author?: string;
}

export interface FiqhHadith {
    arabicText: string;
    turkishText: string;
    source: string;
    authenticity: string;
}

export interface FiqhQuranVerse {
    arabicText: string;
    turkishText: string;
    reference: string;
}

export interface FiqhResponse {
    summary: string;
    madhahibPositions: MadhabPosition[];
    /** Alte KI-Hadise (nur in alten Verlaufseinträgen). */
    relevantHadiths?: FiqhHadith[];
    /** Alte KI-Ayetler (nur in alten Verlaufseinträgen). */
    relevantQuranVerses?: FiqhQuranVerse[];
    /** Neu: geprüfte Belege. */
    verified?: boolean;
    hadithEvidence?: VerifiedHadith[];
    quranEvidence?: VerifiedAyah[];
    evidenceNote?: string;
    /** Quellartikel, aus denen die Mezhep-Ansichten stammen. */
    encyclopediaSources?: EncyclopediaSource[];
}


// --- Risale Search Types ---

export interface RisaleSourceInfo {
    book: string;
    section: string;
    pageNumber?: string;
}

export interface RisaleExcerpt {
    originalText: string;
    source: RisaleSourceInfo;
}

export interface RisalePoint {
    pointTitle: string; // e.g., "Birinci Düstur"
    originalText: string;
    source: RisaleSourceInfo;
}

export interface RisaleResponse {
    overallSummary: string;
    excerpts: RisaleExcerpt[];
    relatedPointsTitle: string; // e.g., "İhlas Risalesi'nin Dört Düsturu"
    relatedPoints: RisalePoint[];
}

// --- Dua & Zikir Search Types ---

export interface DuaSourceInfo {
    sourceText: string; // e.g., "Sahih-i Buhari, Vudu, 10" or "Risale-i Nur, Lem'alar"
    sourceContent: string; // The actual text of the hadith, ayah, or excerpt
}

export interface DuaResponse {
    arabicText: string;
    transliteration: string;
    turkishMeaning: string;
    usageContext: string;
    sources: DuaSourceInfo[];
}

// --- Ilmi Arastirma (Universal Search) Types ---

export interface ArastirmaKuranDelili {
    referans: string;
    arapca: string;
    meal: string;
    sure?: number;
    ayet?: number;
    url?: string;
    dogrulandi?: boolean;
}

export interface ArastirmaHadisDelili {
    kaynak: string;
    arapca: string;
    turkce: string;
    rivayetEden?: string;
    url?: string;
    derece?: string;
    dogrulandi?: boolean;
}

export interface ArastirmaFikihHukmu {
    mezhep: string;
    hukum: string;
    kaynak: string;
}

export interface ArastirmaRisaleIktibas {
    metin: string;
    kaynak: string;
}

export interface ArastirmaRisalePerspektifi {
    ozet: string;
    iktibaslar: ArastirmaRisaleIktibas[];
}

export interface ArastirmaIlgiliDua {
    arapca: string;
    okunus: string;
    anlam: string;
    kaynak: string;
}

export interface ArastirmaRaporu {
  konuBasligi: string;
  girisOzeti: string;
  adimAdimAnlatim?: { adim: string; aciklama: string; }[];
  kuranDelilleri?: ArastirmaKuranDelili[];
  hadisDelilleri?: ArastirmaHadisDelili[];
  fikihHukumleri?: ArastirmaFikihHukmu[];
  risaleINurPerspektifi?: ArastirmaRisalePerspektifi;
  ilgiliDualar?: ArastirmaIlgiliDua[];
  hadisAramaKelimeleri?: string[];
  /** true = Ayet/Hadis-Belege wurden aus Datenbanken geprüft. */
  dogrulandi?: boolean;
}

export interface IlmiArastirmaHistoryItem {
    id: string;
    question: string;
    customTitle?: string;
    response: ArastirmaRaporu;
}
