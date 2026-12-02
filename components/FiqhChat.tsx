import React, { useState, useRef, useEffect, useCallback } from 'react';
import * as htmlToImage from 'html-to-image';
import * as pako from 'pako';
import type { FiqhResponse, FiqhSourceInfo } from '../types';
import Spinner from './Spinner';
import { HighlightableText } from './Lugat';
import { answerFiqhQuestion } from '../services/verifiedSearch';
import { diyanetSearchUrl } from '../services/hadithService';
import { VerifiedHadithCard, VerifiedAyahCard, LegacyWarning, hadithToPlainText, ayahToPlainText } from './EvidenceCards';
import { CitedText } from './CitedText';

// --- ICONS ---
const HomeIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h7.5" /></svg>);
const SendIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={className || "w-5 h-5"}><path d="M3.105 2.289a.75.75 0 0 0-.826.95l1.414 4.949a.75.75 0 0 0 .596.596l4.95 1.414a.75.75 0 0 0 .949-.826L10.11 3.105a.75.75 0 0 0-.826-.95L3.105 2.289Z" /><path d="M3.105 2.289a.75.75 0 0 0-.826.95l1.414 4.949a.75.75 0 0 0 .596.596l4.95 1.414a.75.75 0 0 0 .949-.826L10.11 3.105a.75.75 0 0 0-.826-.95L3.105 2.289Z" clipRule="evenodd" /></svg>);
const InfoIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" /></svg>);
const CloseIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>);
const CopyIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m9.375 0-9.375 0" /></svg>);
const CheckIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>);
const DownloadIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>);
const HistoryIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>);
const TrashIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.134-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.067-2.09 1.02-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>);
const EditIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" /></svg>);
const ShareIcon: React.FC<{ className?: string }> = ({ className }) => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-6 h-6"}><path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.186 2.25 2.25 0 0 0-3.933 2.186Z" /></svg>);
const MiniSpinner: React.FC = () => (<div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>);
const AccordionIcon: React.FC<{ isOpen: boolean }> = ({ isOpen }) => (<svg className={`w-5 h-5 transition-transform duration-300 text-gray-500 ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>);


type Message = {
    role: 'user' | 'model';
    content: string | FiqhResponse;
};

type HistoryItem = {
    id: string;
    question: string;
    customTitle?: string;
    response: FiqhResponse;
};

const FiqhSourceDetailModal: React.FC<{ sourceInfo: FiqhSourceInfo; onClose: () => void }> = ({ sourceInfo, onClose }) => {
    return (
        <div
            className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-fade-in"
            onClick={onClose}
        >
            <div
                className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md p-6 animate-scale-in"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xl font-bold">Fıkıh Kaynak Detayları</h3>
                    <button onClick={onClose} className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700">
                        <CloseIcon />
                    </button>
                </div>
                <ul className="space-y-3 text-gray-700 dark:text-gray-300">
                    <li className="flex justify-between border-b pb-2 dark:border-gray-700">
                        <span className="font-semibold">Eser Adı:</span>
                        <span className="text-right">{sourceInfo.bookTitle}</span>
                    </li>
                    {sourceInfo.author && (
                        <li className="flex justify-between border-b pb-2 dark:border-gray-700">
                            <span className="font-semibold">Yazar:</span>
                            <span className="text-right">{sourceInfo.author}</span>
                        </li>
                    )}
                    {sourceInfo.volume && (
                        <li className="flex justify-between border-b pb-2 dark:border-gray-700">
                            <span className="font-semibold">Cilt No:</span>
                            <span>{sourceInfo.volume}</span>
                        </li>
                    )}
                    {sourceInfo.pageNumber && (
                        <li className="flex justify-between">
                            <span className="font-semibold">Sayfa No:</span>
                            <span>{sourceInfo.pageNumber}</span>
                        </li>
                    )}
                </ul>
            </div>
        </div>
    );
};

const StructuredSummary: React.FC<{ text: string; anchorPrefix?: string }> = ({ text, anchorPrefix }) => {
    const [openIndex, setOpenIndex] = useState<number | null>(null);

    const parseSummary = (text: string) => {
        const listItems = text.match(/^\d+\.\s+.*$/gm); // Find lines starting with "1. ", "2. " etc.
        if (!listItems || listItems.length < 2) {
            return null;
        }

        const parts = text.split(/\n\n(?=\d+\.\s+)/);
        if (parts.length < 2) return null;

        const intro = parts[0].match(/^\d+\.\s+/) ? '' : parts[0];
        const itemsRaw = intro ? parts.slice(1) : parts;

        const items = itemsRaw.map(part => {
            const firstLineEnd = part.indexOf('\n');
            if (firstLineEnd === -1) {
                return { title: part.trim().replace(/^\d+\.\s+/, '').replace(/\*+/g, ''), content: '' };
            }
            const title = part.substring(0, firstLineEnd).trim().replace(/^\d+\.\s+/, '').replace(/\*+/g, '');
            const content = part.substring(firstLineEnd + 1).trim();
            return { title, content };
        }).filter(item => item.title && item.content);

        if (items.length < 2) return null;

        return { intro, items };
    };

    const structuredData = parseSummary(text);

    if (!structuredData) {
        return <CitedText text={text} anchorPrefix={anchorPrefix} />;
    }

    const toggleItem = (index: number) => {
        setOpenIndex(openIndex === index ? null : index);
    };

    return (
        <div>
            {structuredData.intro && <div className="mb-4"><CitedText text={structuredData.intro} anchorPrefix={anchorPrefix} /></div>}
            <div className="space-y-2">
                {structuredData.items.map((item, index) => (
                    <div key={index} className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
                        <button
                            onClick={() => toggleItem(index)}
                            className="w-full flex justify-between items-center text-left p-4 font-semibold text-lg text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                        >
                            <span>{item.title.replace(/\s?\[[AH]\d+\]/g, '')}</span>
                            <AccordionIcon isOpen={openIndex === index} />
                        </button>
                        {openIndex === index && (
                            <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
                                <CitedText text={item.content} anchorPrefix={anchorPrefix} />
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};


const FiqhChat: React.FC<{ onGoHome: () => void }> = ({ onGoHome }) => {
    const [messages, setMessages] = useState<Message[]>([]);
    const [userInput, setUserInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fiqhSourceModalData, setFiqhSourceModalData] = useState<FiqhSourceInfo | null>(null);
    const [copiedMessageIndex, setCopiedMessageIndex] = useState<number | null>(null);

    // History State
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
    const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
    const [editingTitle, setEditingTitle] = useState('');
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [sharingId, setSharingId] = useState<string | null>(null);
    const [isHistoryLoaded, setIsHistoryLoaded] = useState(false);

    const chatContainerRef = useRef<HTMLDivElement>(null);
    const responseCardRefs = useRef<(HTMLDivElement | null)[]>([]);

    const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        setTimeout(() => setNotification(null), 3000);
    };

    const handleHistoryItemClick = useCallback((item: HistoryItem) => {
        setActiveHistoryId(item.id);
        setMessages([
            { role: 'user', content: item.question },
            { role: 'model', content: item.response }
        ]);
        setIsHistoryOpen(false);
    }, []);

    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [messages]);

    // History & URL Import Load/Save Effects
    useEffect(() => {
        try {
            const storedHistory = localStorage.getItem('fiqhChatHistory');
            if (storedHistory) {
                setHistory(JSON.parse(storedHistory));
            }

            const importedDataString = sessionStorage.getItem('importedDataFor_fiqh');
            if (importedDataString) {
                sessionStorage.removeItem('importedDataFor_fiqh');
                const importedItem: HistoryItem = JSON.parse(importedDataString);
                setHistory(prev => {
                    if (prev.some(item => item.id === importedItem.id)) return prev;
                    return [importedItem, ...prev];
                });
                handleHistoryItemClick(importedItem);
            }
        } catch (e) {
            console.error("Failed to load or import history", e);
            showNotification('Geçmiş verisi işlenemedi.', 'error');
        } finally {
            setIsHistoryLoaded(true);
        }
    }, [handleHistoryItemClick]);

    useEffect(() => {
        if (!isHistoryLoaded) return;
        try {
            localStorage.setItem('fiqhChatHistory', JSON.stringify(history));
        } catch (e) {
            console.error("Failed to save history", e);
        }
    }, [history, isHistoryLoaded]);

    const handleCopy = (response: FiqhResponse, index: number) => {
        let textToCopy = `Soru: ${typeof messages[index - 1]?.content === 'string' ? messages[index - 1].content : ''}\n\nÖzet:\n${response.summary}\n\n`;

        if (response.madhahibPositions?.length > 0) {
            textToCopy += "Mezheplerin Görüşleri:\n";
            response.madhahibPositions.forEach(p => {
                const sourceParts = [p.source?.bookTitle, p.source?.author, p.source?.volume ? `Cilt ${p.source.volume}` : null, p.source?.pageNumber ? `Sayfa ${p.source.pageNumber}` : null].filter(Boolean);
                textToCopy += `- ${p.madhab} Mezhebi: ${p.position}\n`;
                if (p.tdvSource) textToCopy += `  (TDV İslâm Ansiklopedisi, "${p.tdvSource.title}": "${p.tdvSource.quote}" – ${p.tdvSource.url})\n`;
                if (sourceParts.length) textToCopy += `  (Temel eser: ${sourceParts.join(', ')})\n`;
                textToCopy += '\n';
            });
            response.encyclopediaLinks?.forEach(l => { textToCopy += `Kontrol için: TDV İslâm Ansiklopedisi, "${l.title}" – ${l.url}\n`; });
        }

        if (response.quranEvidence?.length) {
            textToCopy += "Kur'an'dan Deliller:\n";
            response.quranEvidence.forEach((a, i) => { textToCopy += `[Ayet ${i + 1}] ${ayahToPlainText(a)}\n\n`; });
        }
        if (response.hadithEvidence?.length) {
            textToCopy += "Hadislerden Deliller:\n";
            response.hadithEvidence.forEach((h, i) => { textToCopy += `[Hadis ${i + 1}] ${hadithToPlainText(h)}\n\n`; });
        }

        if (response.relevantHadiths && response.relevantHadiths.length > 0) {
            textToCopy += "İlgili Hadisler:\n";
            response.relevantHadiths.forEach(h => {
                textToCopy += `${h.arabicText}\n`;
                textToCopy += `"${h.turkishText}"\n`;
                textToCopy += `(Kaynak: ${h.source}, Sıhhat: ${h.authenticity})\n\n`;
            });
        }

        if (response.relevantQuranVerses && response.relevantQuranVerses.length > 0) {
            textToCopy += "İlgili Kur'an Ayetleri:\n";
            response.relevantQuranVerses.forEach(v => {
                textToCopy += `${v.arabicText}\n`;
                textToCopy += `"${v.turkishText}"\n`;
                textToCopy += `(Kaynak: ${v.reference})\n\n`;
            });
        }

        navigator.clipboard.writeText(textToCopy.trim()).then(() => {
            setCopiedMessageIndex(index);
            setTimeout(() => setCopiedMessageIndex(null), 2500);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            setError("Metin panoya kopyalanamadı.");
        });
    };

    const handleDownload = (index: number) => {
        const node = responseCardRefs.current[index];
        if (node) {
            const isDarkMode = document.documentElement.classList.contains('dark');
            htmlToImage.toPng(node, {
                backgroundColor: isDarkMode ? '#1f2937' : '#ffffff',
                filter: (element) => {
                    return !element.classList?.contains('exclude-from-download');
                }
            })
                .then((dataUrl) => {
                    const link = document.createElement('a');
                    link.download = 'fiqh-cevap-kart.png';
                    link.href = dataUrl;
                    link.click();
                })
                .catch((error) => {
                    console.error('Failed to generate image', error);
                    setError('Kart oluşturulurken bir hata oluştu.');
                });
        }
    };

    const getAIResponse = async (prompt: string) => {
        setIsLoading(true);
        setError(null);

        try {
            // Belege (Ayet + Hadis) kommen aus echten Datenbanken; die KI erklärt nur.
            const aiResponse: FiqhResponse = await answerFiqhQuestion(prompt);
            const newAiMessage: Message = { role: 'model', content: aiResponse };
            setMessages(prev => [...prev, newAiMessage]);

            const newHistoryItem: HistoryItem = {
                id: Date.now().toString(),
                question: prompt,
                response: aiResponse
            };
            setHistory(prev => [newHistoryItem, ...prev]);
            setActiveHistoryId(newHistoryItem.id);
            return true;
        } catch (err) {
            console.error("AI Error:", err);
            const message = err instanceof Error && err.message ? err.message : '';
            setError(`Cevap alınırken bir hata oluştu. ${message} Lütfen tekrar deneyin.`.replace(/\s+/g, ' ').trim());
            return false;
        } finally {
            setIsLoading(false);
        }
    };

    const handleSendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!userInput.trim() || isLoading) return;

        setActiveHistoryId(null);
        const newUserMessage: Message = { role: 'user', content: userInput };
        setMessages([newUserMessage]);
        const question = userInput;
        setUserInput('');
        const ok = await getAIResponse(question);
        // Bei einem Fehler die Frage wieder ins Feld setzen, damit man nur erneut senden muss.
        if (!ok) setUserInput(question);
    };

    const handleClearHistory = () => {
        setHistory([]);
        setMessages([]);
        setActiveHistoryId(null);
    };

    const handleDeleteHistoryItem = (e: React.MouseEvent, idToDelete: string) => {
        e.stopPropagation();
        setHistory(prev => prev.filter(item => item.id !== idToDelete));
        if (activeHistoryId === idToDelete) {
            setMessages([]);
            setActiveHistoryId(null);
        }
    };

    const handleEditHistoryItem = (e: React.MouseEvent, item: HistoryItem) => {
        e.stopPropagation();
        setEditingHistoryId(item.id);
        setEditingTitle(item.customTitle || item.question);
    };

    const handleSaveHistoryTitle = (id: string) => {
        setHistory(prev => prev.map(item =>
            item.id === id ? { ...item, customTitle: editingTitle } : item
        ));
        setEditingHistoryId(null);
        setEditingTitle('');
    };

    const handleShareHistoryItem = async (e: React.MouseEvent, item: HistoryItem) => {
        e.stopPropagation();
        setSharingId(item.id);
        try {
            const jsonString = JSON.stringify(item);
            const compressed = pako.deflate(jsonString);

            let binaryString = '';
            for (let i = 0; i < compressed.length; i++) {
                binaryString += String.fromCharCode(compressed[i]);
            }

            const encodedData = btoa(binaryString);
            const shareUrl = `${window.location.origin}${window.location.pathname}#/?module=fiqh&v=2&data=${encodeURIComponent(encodedData)}`;

            navigator.clipboard.writeText(shareUrl);
            showNotification('Paylaşım linki kopyalandı!');

        } catch (err) {
            console.error("Paylaşım başarısız:", err);
            showNotification('Link oluşturulurken bir hata oluştu.', 'error');
        } finally {
            setSharingId(null);
        }
    };

    return (
        <div className="flex h-app bg-gray-50 dark:bg-gray-900 relative overflow-hidden">
            {notification && (
                <div className={`fixed bottom-5 right-5 above-nav p-4 rounded-lg shadow-lg text-white z-50 animate-fade-in ${notification.type === 'success' ? 'bg-teal-500' : 'bg-red-500'}`}>
                    {notification.message}
                </div>
            )}
            {/* History Panel */}
            <aside className={`absolute top-0 left-0 h-full bg-white dark:bg-gray-800 shadow-lg transition-transform duration-300 ease-in-out z-30 flex flex-col ${isHistoryOpen ? 'translate-x-0' : '-translate-x-full'}`} style={{ width: '320px' }}>
                <div className="p-4 border-b dark:border-gray-700 flex justify-between items-center">
                    <h2 className="font-bold text-lg">Geçmiş Sorular</h2>
                    <button onClick={() => setIsHistoryOpen(false)} aria-label="Geçmişi kapat" className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700"><CloseIcon /></button>
                </div>
                {history.length > 0 ? (
                    <ul className="flex-1 overflow-y-auto p-2 space-y-1">
                        {history.map(item => (
                            <li key={item.id} className={`rounded-md group relative ${activeHistoryId === item.id ? 'bg-teal-100 dark:bg-teal-900' : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                                {editingHistoryId === item.id ? (
                                    <div className="p-2.5">
                                        <input
                                            type="text"
                                            value={editingTitle}
                                            onChange={(e) => setEditingTitle(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && handleSaveHistoryTitle(item.id)}
                                            className="w-full text-sm p-1 border rounded dark:bg-gray-800 dark:border-gray-600"
                                            autoFocus
                                        />
                                        <div className="flex justify-end space-x-2 mt-2">
                                            <button onClick={() => setEditingHistoryId(null)} className="text-xs px-2 py-1">İptal</button>
                                            <button onClick={() => handleSaveHistoryTitle(item.id)} className="text-xs px-2 py-1 bg-teal-600 text-white rounded">Kaydet</button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between">
                                        <button onClick={() => handleHistoryItemClick(item)} className="flex-1 text-left p-2.5 text-sm truncate" title={item.customTitle || item.question}>
                                            {item.customTitle || item.question}
                                        </button>
                                        <div className="flex items-center space-x-1 pr-2 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                                            <button onClick={(e) => handleEditHistoryItem(e, item)} title="Yeniden Adlandır" className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600"><EditIcon className="w-4 h-4 text-gray-500" /></button>
                                            <button onClick={(e) => handleShareHistoryItem(e, item)} title="Paylaş" className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600" disabled={sharingId === item.id}>
                                                {sharingId === item.id ? <MiniSpinner /> : <ShareIcon className="w-4 h-4 text-gray-500" />}
                                            </button>
                                            <button onClick={(e) => handleDeleteHistoryItem(e, item.id)} title="Sil" className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600"><TrashIcon className="w-4 h-4 text-red-500" /></button>
                                        </div>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <div className="flex-1 flex items-center justify-center text-center p-4 text-gray-500">
                        <p>Henüz soru geçmişiniz yok.</p>
                    </div>
                )}
                <div className="p-3 border-t dark:border-gray-700">
                    {history.length > 0 && (
                        <button onClick={handleClearHistory} className="w-full flex items-center justify-center space-x-2 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white shadow-sm hover:bg-red-700">
                            <TrashIcon className="w-4 h-4" />
                            <span>Tüm Geçmişi Temizle</span>
                        </button>
                    )}
                </div>
            </aside>

            <div className="flex flex-col flex-1 h-app">
                <header className="flex-shrink-0 bg-white dark:bg-gray-800 shadow-md p-4 flex justify-between items-center z-20">
                    <div className="flex items-center space-x-2">
                        <button onClick={() => setIsHistoryOpen(true)} aria-label="Geçmişi aç" title="Geçmiş" className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700">
                            <HistoryIcon className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-lg sm:text-2xl font-bold text-gray-800 dark:text-gray-200">Fıkıh Soru & Cevap</h1>
                            <p className="hidden sm:block text-sm text-gray-500 dark:text-gray-400">Ayet ve hadis delilleriyle, dört mezhebe göre</p>
                        </div>
                    </div>
                    <button onClick={onGoHome} className="flex items-center space-x-2 px-4 py-2 rounded-md text-sm font-medium bg-white dark:bg-gray-700 shadow-sm hover:bg-gray-100 dark:hover:bg-gray-600">
                        <HomeIcon className="w-5 h-5" />
                        <span>Anasayfa</span>
                    </button>
                </header>

                <main ref={chatContainerRef} className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 select-text">
                    {messages.length === 0 && !isLoading && (
                        <div className="text-center text-gray-500 dark:text-gray-400 pt-16">
                            <p className="text-lg">Fıkhî bir soru sorun.</p>
                            <p className="text-sm">Örn: "Seferi namazı nasıl kılınır?"</p>
                        </div>
                    )}
                    {messages.map((msg, index) => (
                        <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            {typeof msg.content === 'string' ? (
                                <div className="max-w-lg lg:max-w-2xl px-4 py-3 rounded-xl bg-teal-500 text-white shadow-md">
                                    {msg.content}
                                </div>
                            ) : (
                                <div
                                    ref={el => { responseCardRefs.current[index] = el; }}
                                    className="max-w-2xl lg:max-w-4xl w-full px-5 py-4 rounded-xl bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 shadow-md space-y-6 relative"
                                >
                                    <div className="absolute top-3 right-3 flex space-x-1 exclude-from-download">
                                        <button
                                            onClick={() => handleCopy(msg.content as FiqhResponse, index)}
                                            title="Cevabı kopyala"
                                            className="p-2 rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                                        >
                                            {copiedMessageIndex === index ? <CheckIcon className="w-5 h-5 text-green-500" /> : <CopyIcon className="w-5 h-5" />}
                                        </button>
                                        <button
                                            onClick={() => handleDownload(index)}
                                            title="Cevabı kart olarak indir"
                                            className="p-2 rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                                        >
                                            <DownloadIcon className="w-5 h-5" />
                                        </button>
                                    </div>

                                    {/* Summary */}
                                    <section>
                                        <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-2">Özet</h2>
                                        <StructuredSummary text={msg.content.summary} anchorPrefix={`ev-${index}`} />
                                        {msg.content.evidenceNote && (
                                            <p className="mt-3 p-3 text-sm rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200">{msg.content.evidenceNote}</p>
                                        )}
                                    </section>

                                    {/* Madhahib */}
                                    {msg.content.madhahibPositions?.length > 0 && (
                                        <section>
                                            <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-1">Mezheplerin Görüşleri</h2>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                                                {msg.content.madhahibPositions.some(p => p.tdvSource)
                                                    ? 'Yeşil işaretli görüşleri yapay zekâ TDV İslâm Ansiklopedisi maddesini okuyarak özetledi; alıntıyı ve bağlantıyı kontrol edebilirsiniz. Turuncu olanlar doğrulanmamış yapay zekâ özetidir.'
                                                    : 'Yapay zekâ özeti: kaynakla doğrulanamadı.'}
                                                {(msg.content.encyclopediaLinks?.length ?? 0) > 0 && (
                                                    <>
                                                        {' '}Ayrıca bakınız:{' '}
                                                        {msg.content.encyclopediaLinks!.map((l, li) => (
                                                            <React.Fragment key={l.url}>
                                                                {li > 0 && ', '}
                                                                <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1 underline font-semibold text-teal-700 dark:text-teal-400">TDV İslâm Ansiklopedisi: “{l.title}” ↗</a>
                                                            </React.Fragment>
                                                        ))}
                                                    </>
                                                )}
                                            </p>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {msg.content.madhahibPositions.map((item, i) => (
                                                    <div key={i} className={`p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border-l-4 ${item.tdvSource ? 'border-emerald-500' : 'border-amber-500'} flex flex-col justify-between`}>
                                                        <div>
                                                            <h3 className="font-semibold text-gray-800 dark:text-gray-200">{item.madhab} Mezhebi</h3>
                                                            {item.tdvSource ? (
                                                                <a href={item.tdvSource.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-1 min-h-8 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                                                                    ✓ TDV İslâm Ansiklopedisi, “{item.tdvSource.title}” ↗
                                                                </a>
                                                            ) : (
                                                                <span className="inline-block mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">⚠ Doğrulanmamış yapay zekâ özeti</span>
                                                            )}
                                                            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                                                                <HighlightableText>{item.position}</HighlightableText>
                                                            </p>
                                                            {item.tdvSource?.quote && (
                                                                <blockquote className="mt-2 pl-3 border-l-2 border-emerald-300 dark:border-emerald-700 text-xs italic text-gray-500 dark:text-gray-400">
                                                                    “{item.tdvSource.quote}”
                                                                </blockquote>
                                                            )}
                                                        </div>
                                                        {item.source?.bookTitle && (
                                                            <div className="text-right mt-3 pt-2 border-t border-gray-200 dark:border-gray-600">
                                                                <button
                                                                    onClick={() => setFiqhSourceModalData(item.source)}
                                                                    className="inline-block px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/50 rounded-full hover:bg-amber-200 dark:hover:bg-amber-900 transition-colors"
                                                                >
                                                                    Temel eser: {item.source.bookTitle}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                    {msg.content.verified ? (
                                        <>
                                            {(msg.content.quranEvidence?.length ?? 0) > 0 && (
                                                <section>
                                                    <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-3">Kur'an'dan Deliller</h2>
                                                    <div className="space-y-4">
                                                        {msg.content.quranEvidence!.map((a, i) => (
                                                            <VerifiedAyahCard key={a.ref} ayah={a} label={`Ayet ${i + 1}`} id={`ev-${index}-A${i + 1}`} />
                                                        ))}
                                                    </div>
                                                </section>
                                            )}
                                            {(msg.content.hadithEvidence?.length ?? 0) > 0 && (
                                                <section>
                                                    <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-3">Hadislerden Deliller</h2>
                                                    <div className="space-y-4">
                                                        {msg.content.hadithEvidence!.map((h, i) => (
                                                            <VerifiedHadithCard key={h.id} hadith={h} label={`Hadis ${i + 1}`} id={`ev-${index}-H${i + 1}`} />
                                                        ))}
                                                    </div>
                                                </section>
                                            )}
                                            {!msg.content.quranEvidence?.length && !msg.content.hadithEvidence?.length && (
                                                <p className="p-3 text-sm rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200">Bu soru için veri tabanında doğrudan bir ayet veya hadis delili bulunamadı. Yukarıdaki açıklamayı dikkatle değerlendirin.</p>
                                            )}
                                            <a
                                                href={diyanetSearchUrl(typeof messages[index - 1]?.content === 'string' ? messages[index - 1].content as string : '')}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="exclude-from-download inline-flex items-center min-h-11 px-4 rounded-lg text-sm font-semibold bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200"
                                            >
                                                Diyanet Din İşleri Yüksek Kurulu'nda bu konuyu ara ↗
                                            </a>
                                        </>
                                    ) : (
                                        <>
                                            <LegacyWarning />
                                    {/* Hadiths */}
                                    {(msg.content.relevantHadiths?.length ?? 0) > 0 && (
                                        <section>
                                            <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-3">İlgili Hadisler</h2>
                                            <div className="space-y-4">
                                                {msg.content.relevantHadiths!.map((hadith, i) => (
                                                    <div key={i} className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                                                        <p dir="rtl" className="font-amiri text-lg text-right leading-relaxed mb-2">{hadith.arabicText}</p>
                                                        <p className="text-gray-600 dark:text-gray-400 italic mb-3">
                                                            "<HighlightableText>{hadith.turkishText}</HighlightableText>"
                                                        </p>
                                                        <div className="flex justify-between items-center text-xs text-gray-500 dark:text-gray-400">
                                                            <span className="font-semibold px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded-md">{hadith.source}</span>
                                                            <span className="font-semibold px-2 py-1 bg-teal-100 dark:bg-teal-900/70 text-teal-700 dark:text-teal-300 rounded-md">Sıhhat: {hadith.authenticity}</span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                    {/* Quran Verses */}
                                    {(msg.content.relevantQuranVerses?.length ?? 0) > 0 && (
                                        <section>
                                            <h2 className="text-xl font-bold text-teal-600 dark:text-teal-400 mb-3">İlgili Kur'an Ayetleri</h2>
                                            <div className="space-y-4">
                                                {msg.content.relevantQuranVerses!.map((verse, i) => (
                                                    <div key={i} className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                                                        <p dir="rtl" className="font-amiri text-lg text-right leading-relaxed mb-2">{verse.arabicText}</p>
                                                        <p className="text-gray-600 dark:text-gray-400 italic mb-3">
                                                            "<HighlightableText>{verse.turkishText}</HighlightableText>"
                                                        </p>
                                                        <div className="text-right text-xs text-gray-500 dark:text-gray-400">
                                                            <span className="font-semibold px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded-md">{verse.reference}</span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                        </>
                                    )}
                                    {/* Disclaimer */}
                                    <div className="!mt-8 flex items-start space-x-3 p-3 text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/40 rounded-lg border border-amber-200 dark:border-amber-900/60 exclude-from-download">
                                        <InfoIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
                                        <p>Ayet ve hadis metinleri veri tabanından alınmıştır; özet ve mezhep görüşleri ise yapay zekâ tarafından yazılmıştır. Dinî bir konuda karar vermeden önce delilleri kaynağında okuyun ve bir hocaya ya da Diyanet'e danışın.</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}

                    {isLoading && (
                        <div className="flex justify-start">
                            <div className="max-w-2xl px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-md flex items-center gap-3" role="status" aria-live="polite">
                                <Spinner />
                                <p className="text-sm text-gray-600 dark:text-gray-400">Ayet ve hadis delilleri aranıyor, cevap hazırlanıyor… (20–40 sn)</p>
                            </div>
                        </div>
                    )}
                    {error && <p className="text-center text-red-500">{error}</p>}
                </main>

                <footer className="flex-shrink-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white dark:bg-gray-800 border-t dark:border-gray-700 z-20">
                    <form onSubmit={handleSendMessage} className="flex items-center space-x-3">
                        <input
                            type="text"
                            value={userInput}
                            onChange={(e) => setUserInput(e.target.value)}
                            placeholder="Bir fıkıh sorusu yazın..."
                            className="flex-1 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:outline-none dark:bg-gray-700 dark:border-gray-600 dark:text-gray-100"
                            disabled={isLoading}
                        />
                        <button
                            type="submit"
                            disabled={isLoading || !userInput.trim()}
                            className="p-3 bg-teal-600 text-white rounded-lg shadow-md hover:bg-teal-700 disabled:bg-teal-400 disabled:cursor-not-allowed transition-colors"
                        >
                            <SendIcon className="w-6 h-6" />
                        </button>
                    </form>
                </footer>
            </div>
            {fiqhSourceModalData && (
                <FiqhSourceDetailModal
                    sourceInfo={fiqhSourceModalData}
                    onClose={() => setFiqhSourceModalData(null)}
                />
            )}
        </div>
    );
};

export default FiqhChat;
