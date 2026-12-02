import React, { useState } from 'react';
import type { VerifiedHadith, VerifiedAyah } from '../types';
import { GRADE_LABELS, translateGrade } from '../services/hadithService';
import { HighlightableText } from './Lugat';

const ExternalIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className={className || 'w-4 h-4'} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>
);
const ShieldIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className={className || 'w-4 h-4'} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
);
const CopyIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className={className || 'w-4 h-4'} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" /></svg>
);
const CheckIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={className || 'w-4 h-4'} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
);

const TONE_CLASSES: Record<string, string> = {
    good: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
    ok: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300',
    warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
    bad: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
    neutral: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
};

export const VerifiedBadge: React.FC<{ label?: string }> = ({ label = 'Veri tabanından' }) => (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300" title="Bu metin yapay zekâ tarafından yazılmadı; doğrudan hadis/Kur'an veri tabanından alındı.">
        <ShieldIcon className="w-3.5 h-3.5" />{label}
    </span>
);

export const hadithToPlainText = (h: VerifiedHadith): string => {
    const lines = [h.arabicText, '', h.turkishText || h.englishText || ''];
    lines.push('', `Kaynak: ${h.bookName}, No: ${h.displayNumber}${h.sectionName ? ` (${h.sectionName})` : ''}`);
    lines.push(`Derece: ${GRADE_LABELS[h.gradeClass].label}`);
    lines.push(h.url);
    return lines.join('\n');
};

export const ayahToPlainText = (a: VerifiedAyah): string =>
    `${a.arabicText}\n\n"${a.turkishText}"\n\n${a.surahName} Sûresi, ${a.ref} (Diyanet meali)\n${a.url}`;

const useCopy = () => {
    const [copied, setCopied] = useState(false);
    const copy = (text: string) => {
        navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }).catch(() => { /* Zwischenablage nicht verfügbar */ });
    };
    return { copied, copy };
};

export const VerifiedHadithCard: React.FC<{ hadith: VerifiedHadith; label?: string; id?: string }> = ({ hadith, label, id }) => {
    const [showArabic, setShowArabic] = useState(false);
    const [showGrades, setShowGrades] = useState(false);
    const [showCommentary, setShowCommentary] = useState(false);
    const { copied, copy } = useCopy();
    const grade = GRADE_LABELS[hadith.gradeClass] ?? GRADE_LABELS.unknown;
    const mainText = hadith.turkishText || hadith.englishText;
    const isLongArabic = hadith.arabicText.length > 260;

    return (
        <article id={id} className="p-4 bg-gray-50 dark:bg-gray-700/40 rounded-xl border-l-4 border-teal-500 space-y-3 scroll-mt-24">
            <div className="flex flex-wrap items-center gap-2">
                {label && <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-teal-600 text-white">{label}</span>}
                <VerifiedBadge />
                <button
                    type="button"
                    onClick={() => setShowGrades(v => !v)}
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${TONE_CLASSES[grade.tone]}`}
                    aria-expanded={showGrades}
                    title="Hadis âlimlerinin değerlendirmelerini göster"
                >
                    {grade.label}{hadith.grades.length > 0 ? ' ▾' : ''}
                </button>
            </div>

            {showGrades && hadith.grades.length > 0 && (
                <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-0.5 pl-1">
                    {hadith.grades.map((g, i) => <li key={i}><span className="font-semibold">{g.name}:</span> {translateGrade(g.grade)} <span className="opacity-60">({g.grade})</span></li>)}
                </ul>
            )}
            {showGrades && hadith.grades.length === 0 && (hadith.book === 'bukhari' || hadith.book === 'muslim') && (
                <p className="text-xs text-gray-600 dark:text-gray-400">Buhârî ve Müslim'in Sahîh'lerindeki hadisler, hadis âlimlerince sahih kabul edilir.</p>
            )}

            {mainText ? (
                <>
                    <p className="text-gray-800 dark:text-gray-200 leading-relaxed">
                        <HighlightableText>{mainText}</HighlightableText>
                    </p>
                    {hadith.turkishText && hadith.turkishCommentary && (
                        <div>
                            <button type="button" onClick={() => setShowCommentary(v => !v)} aria-expanded={showCommentary} className="min-h-11 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:underline">
                                {showCommentary ? 'Açıklamayı gizle' : 'Çevirmenin açıklamasını göster (şerh)'}
                            </button>
                            {showCommentary && (
                                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-line border-l-2 border-gray-300 dark:border-gray-600 pl-3">
                                    <HighlightableText>{hadith.turkishCommentary}</HighlightableText>
                                </p>
                            )}
                        </div>
                    )}
                    {!hadith.turkishText && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">Bu hadisin Türkçe çevirisi veri tabanında yok; İngilizce çevirisi gösteriliyor.</p>
                    )}
                </>
            ) : (
                <p className="text-sm text-gray-500">Bu hadisin çevirisi veri tabanında yok; yalnızca Arapça metni mevcut.</p>
            )}

            <div>
                <p dir="rtl" lang="ar" className={`font-amiri text-xl text-right leading-loose text-gray-800 dark:text-gray-200 ${!showArabic && isLongArabic ? 'line-clamp-3' : ''}`}>
                    {hadith.arabicText}
                </p>
                {isLongArabic && (
                    <button type="button" onClick={() => setShowArabic(v => !v)} className="mt-1 text-sm font-medium text-teal-700 dark:text-teal-400 py-2">
                        {showArabic ? 'Arapça metni kısalt' : 'Arapça metnin tamamını göster (senediyle)'}
                    </button>
                )}
            </div>

            {hadith.note && (
                <p className="text-sm text-gray-600 dark:text-gray-400 bg-white/70 dark:bg-gray-800/60 rounded-lg px-3 py-2">
                    <span className="font-semibold">Neden bu hadis? </span>{hadith.note}
                    <span className="block text-xs opacity-70 mt-0.5">Bu açıklama yapay zekâya aittir; hadis metni değildir.</span>
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-gray-600">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {hadith.bookName}, No: {hadith.displayNumber}
                    {hadith.sectionName && <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">Bölüm: {hadith.sectionName}</span>}
                </p>
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => copy(hadithToPlainText(hadith))} className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600" aria-label="Hadisi kaynağıyla kopyala" title="Kopyala">
                        {copied ? <CheckIcon className="w-5 h-5 text-green-600" /> : <CopyIcon className="w-5 h-5" />}
                    </button>
                    <a href={hadith.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-sm font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-900/40 hover:bg-teal-100 dark:hover:bg-teal-900">
                        Kaynakta aç <ExternalIcon />
                    </a>
                </div>
            </div>
        </article>
    );
};

export const VerifiedAyahCard: React.FC<{ ayah: VerifiedAyah; label?: string; id?: string }> = ({ ayah, label, id }) => {
    const { copied, copy } = useCopy();
    const openInReader = () => {
        if (!ayah.page) return;
        window.dispatchEvent(new CustomEvent('navigateToQuran', { detail: { page: ayah.page, ayahNumber: ayah.globalNumber } }));
    };
    return (
        <article id={id} className="p-4 bg-gray-50 dark:bg-gray-700/40 rounded-xl border-l-4 border-emerald-600 space-y-3 scroll-mt-24">
            <div className="flex flex-wrap items-center gap-2">
                {label && <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-700 text-white">{label}</span>}
                <VerifiedBadge label="Kur'an veri tabanından" />
            </div>
            <p dir="rtl" lang="ar" className="font-amiri text-2xl text-right leading-loose text-gray-800 dark:text-gray-200">{ayah.arabicText}</p>
            <p className="text-gray-800 dark:text-gray-200 leading-relaxed">"<HighlightableText>{ayah.turkishText}</HighlightableText>"</p>
            {ayah.note && <p className="text-sm text-gray-600 dark:text-gray-400">{ayah.note}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-gray-600">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {ayah.surahName} Sûresi, {ayah.ref}
                    <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">Meal: Diyanet İşleri Başkanlığı</span>
                </p>
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => copy(ayahToPlainText(ayah))} className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600" aria-label="Ayeti kopyala" title="Kopyala">
                        {copied ? <CheckIcon className="w-5 h-5 text-green-600" /> : <CopyIcon className="w-5 h-5" />}
                    </button>
                    {ayah.page && (
                        <button type="button" onClick={openInReader} className="min-h-11 px-3 rounded-full text-sm font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/40 hover:bg-emerald-100">
                            Mushafta aç
                        </button>
                    )}
                    <a href={ayah.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-sm font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-900/40 hover:bg-teal-100">
                        quran.com <ExternalIcon />
                    </a>
                </div>
            </div>
        </article>
    );
};

/** Hinweis für alte, von der KI geschriebene Einträge im Verlauf. */
export const LegacyWarning: React.FC = () => (
    <div className="p-3 text-sm rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
        <strong>Eski kayıt:</strong> Bu cevap, hadis metinlerinin yapay zekâ tarafından yazıldığı eski sürümle oluşturuldu ve doğrulanmamıştır. Güvenilir sonuç için aramayı yeniden yapın.
    </div>
);
