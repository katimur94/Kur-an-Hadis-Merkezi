import React from 'react';
import { HighlightableText } from './Lugat';

/**
 * Zeigt KI-Text mit **fett**, Absätzen und Beleg-Verweisen wie [A1] / [H2].
 * Verweise werden zu antippbaren Chips, die zur passenden Beleg-Karte springen.
 */
export const CitedText: React.FC<{ text: string; anchorPrefix?: string; className?: string }> = ({ text, anchorPrefix, className }) => {
    const jump = (label: string) => {
        if (!anchorPrefix) return;
        const el = document.getElementById(`${anchorPrefix}-${label}`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            el.classList.add('ring-2', 'ring-amber-400');
            setTimeout(() => el.classList.remove('ring-2', 'ring-amber-400'), 1600);
        }
    };

    const renderInline = (line: string, keyBase: string) => {
        const parts = line.split(/(\*\*[^*]+\*\*|\[[AH]\d+\])/g).filter(Boolean);
        return parts.map((part, i) => {
            const key = `${keyBase}-${i}`;
            const bold = part.match(/^\*\*([^*]+)\*\*$/);
            if (bold) return <strong key={key}><HighlightableText>{bold[1]}</HighlightableText></strong>;
            const cite = part.match(/^\[([AH]\d+)\]$/);
            if (cite) {
                const label = cite[1];
                const isAyah = label.startsWith('A');
                return (
                    <button
                        key={key}
                        type="button"
                        onClick={() => jump(label)}
                        className={`inline-flex items-center align-baseline mx-0.5 px-1.5 rounded text-xs font-bold ${isAyah ? 'bg-emerald-700 text-white' : 'bg-teal-600 text-white'}`}
                        title={isAyah ? 'Ayet delilini göster' : 'Hadis delilini göster'}
                    >
                        {isAyah ? `Ayet ${label.slice(1)}` : `Hadis ${label.slice(1)}`}
                    </button>
                );
            }
            return <HighlightableText key={key}>{part}</HighlightableText>;
        });
    };

    const paragraphs = text.split(/\n{2,}/);
    return (
        <div className={className ?? 'space-y-3 text-gray-700 dark:text-gray-300 leading-relaxed'}>
            {paragraphs.map((para, pi) => (
                <p key={pi}>
                    {para.split('\n').map((line, li, arr) => (
                        <React.Fragment key={li}>
                            {renderInline(line, `${pi}-${li}`)}
                            {li < arr.length - 1 && <br />}
                        </React.Fragment>
                    ))}
                </p>
            ))}
        </div>
    );
};
