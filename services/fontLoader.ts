// Schriften erst laden, wenn sie gebraucht werden. Vorher lud jede Seite 15 Google-Schriften
// (viele hundert KB), obwohl man meist nur eine Kur'an-Schrift benutzt.

/** Google-Fonts-Parameter pro Schriftname. */
const GOOGLE_FAMILIES: Record<string, string> = {
    'Amiri Quran': 'Amiri+Quran',
    'Amiri': 'Amiri:wght@400;700',
    'Katibeh': 'Katibeh',
    'Almarai': 'Almarai:wght@400;700',
    'Rakkas': 'Rakkas',
    'Scheherazade New': 'Scheherazade+New:wght@400;700',
    'Noto Naskh Arabic': 'Noto+Naskh+Arabic:wght@400;700',
    'Lateef': 'Lateef',
    'Reem Kufi': 'Reem+Kufi:wght@400;700',
    'Markazi Text': 'Markazi+Text:wght@400;700',
    'Cairo': 'Cairo:wght@400;700',
    'Tajawal': 'Tajawal:wght@400;700',
    'Orbitron': 'Orbitron:wght@400;700',
    'Roboto': 'Roboto:wght@300;400',
};

const requested = new Map<string, Promise<void>>();

/** Erster Schriftname aus einem CSS-Wert wie "'Amiri Quran', serif". */
const familyName = (cssValue: string) => cssValue.split(',')[0].trim().replace(/^['"]|['"]$/g, '');

/** Lädt die Schrift (falls nötig) und wartet, bis sie benutzbar ist. Fehler sind harmlos: dann gilt die Ersatzschrift. */
export const ensureFont = (cssValue: string): Promise<void> => {
    const name = familyName(cssValue);
    const param = GOOGLE_FAMILIES[name];
    if (!param || typeof document === 'undefined') return Promise.resolve();
    const existing = requested.get(name);
    if (existing) return existing;
    const promise = new Promise<void>(resolve => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${param}&display=swap`;
        link.crossOrigin = 'anonymous';
        link.onload = () => {
            // Die Datei selbst kommt erst, wenn Text sie braucht; hier gezielt anstoßen.
            document.fonts?.load(`16px "${name}"`).then(() => resolve(), () => resolve());
        };
        link.onerror = () => resolve();
        document.head.appendChild(link);
    });
    requested.set(name, promise);
    return promise;
};

/** Alle Schriften einer Auswahlliste laden (z. B. wenn die Schriftauswahl geöffnet wird, für die Vorschau). */
export const ensureFonts = (cssValues: string[]) => Promise.all(cssValues.map(ensureFont)).then(() => undefined);
