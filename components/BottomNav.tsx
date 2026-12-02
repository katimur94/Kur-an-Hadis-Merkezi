import React, { useEffect } from 'react';

export type BottomNavView = 'home' | 'quran' | 'hadith' | 'fiqh' | 'namaz';

const Icon: React.FC<{ d: string }> = ({ d }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" className="w-6 h-6" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
);

const ITEMS: { view: BottomNavView; label: string; d: string }[] = [
    { view: 'home', label: 'Ana Sayfa', d: 'm2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h7.5' },
    { view: 'quran', label: "Kur'an", d: 'M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25' },
    { view: 'hadith', label: 'Hadis', d: 'M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z' },
    { view: 'fiqh', label: 'Fıkıh', d: 'M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0 0 12 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 0 1-2.031.352 5.988 5.988 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971Zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 0 1-2.031.352 5.989 5.989 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971Z' },
    { view: 'namaz', label: 'Vakitler', d: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z' },
];

/** Untere Leiste wie in einer App (nur am Handy). Die Höhe steht in --nav-h (index.css). */
const isTextField = (el: EventTarget | null) =>
    el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit', 'file'].includes(el.type));

/**
 * Beim Tippen Leiste ausblenden. Wieder einblenden erst mit kurzer Verzögerung: sonst
 * verschiebt sich beim Tippen auf "Senden" das Layout, bevor der Klick ankommt.
 */
const useHideWhileTyping = () => {
    useEffect(() => {
        const root = document.documentElement;
        let timer: number | undefined;
        const onIn = (e: FocusEvent) => { if (isTextField(e.target)) { window.clearTimeout(timer); root.classList.add('typing'); } };
        const onOut = (e: FocusEvent) => {
            if (!isTextField(e.target)) return;
            window.clearTimeout(timer);
            timer = window.setTimeout(() => { if (!isTextField(document.activeElement)) root.classList.remove('typing'); }, 400);
        };
        document.addEventListener('focusin', onIn);
        document.addEventListener('focusout', onOut);
        return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); window.clearTimeout(timer); root.classList.remove('typing'); };
    }, []);
};

const BottomNav: React.FC<{ current: string; onSelect: (view: BottomNavView) => void }> = ({ current, onSelect }) => {
    useHideWhileTyping();
    return (
    <nav className="bottom-nav md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 backdrop-blur" aria-label="Ana menü">
        <ul className="flex justify-around">
            {ITEMS.map(item => {
                const active = current === item.view;
                return (
                    <li key={item.view} className="flex-1">
                        <button
                            onClick={() => onSelect(item.view)}
                            aria-current={active ? 'page' : undefined}
                            className={`w-full h-15 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${active ? 'text-teal-600 dark:text-teal-400' : 'text-gray-500 dark:text-gray-400 active:text-teal-600'}`}
                        >
                            <Icon d={item.d} />
                            {item.label}
                        </button>
                    </li>
                );
            })}
        </ul>
    </nav>
    );
};

export default BottomNav;
