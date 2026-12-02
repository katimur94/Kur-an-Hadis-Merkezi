import React from 'react';

// Nach einem Update gibt es die alten Programmteile (Dateien mit Hash im Namen) nicht mehr.
// Ein noch offener Tab, der so eine Datei nachlädt, bekäme sonst eine leere Seite.
const RELOAD_KEY = 'dm-chunk-reload-at';

/** Wie React.lazy, lädt aber die Seite einmal neu, wenn ein Programmteil nach einem Update fehlt. */
export const lazyWithReload = <T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) =>
    React.lazy(async () => {
        try {
            return await load();
        } catch (err) {
            let last = 0;
            try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch { /* privat */ }
            if (Date.now() - last > 30_000) {
                try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* privat */ }
                window.location.reload();
                return new Promise<{ default: T }>(() => { /* wartet auf Neuladen */ });
            }
            throw err;
        }
    });

interface State { failed: boolean }

/** Zeigt statt einer leeren Seite einen Hinweis mit "Neu laden"-Knopf. */
export class ChunkErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
    declare props: Readonly<{ children: React.ReactNode }>;
    state: State = { failed: false };
    static getDerivedStateFromError(): State { return { failed: true }; }
    componentDidCatch(error: unknown) { console.error('[ChunkErrorBoundary]', error); }
    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-4 p-6 text-center bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-200">
                <p className="text-lg font-semibold">Sayfa yüklenemedi.</p>
                <p className="text-sm text-gray-600 dark:text-gray-400">İnternet bağlantınızı kontrol edip sayfayı yeniden yükleyin.</p>
                <button
                    onClick={() => window.location.reload()}
                    className="min-h-11 px-5 rounded-lg bg-teal-600 text-white font-semibold hover:bg-teal-700"
                >
                    Yeniden yükle
                </button>
            </div>
        );
    }
}
