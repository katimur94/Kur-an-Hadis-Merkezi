// Gleiche Werte wie `Type` aus @google/genai. Eigene Kopie, damit das komplette
// Google-SDK (mehrere hundert KB) nicht mehr im Browser-Paket landet: der Browser
// braucht nur diese Bezeichner für die JSON-Schemas, die an den Server gehen.
export const Type = {
    TYPE_UNSPECIFIED: 'TYPE_UNSPECIFIED',
    STRING: 'STRING',
    NUMBER: 'NUMBER',
    INTEGER: 'INTEGER',
    BOOLEAN: 'BOOLEAN',
    ARRAY: 'ARRAY',
    OBJECT: 'OBJECT',
    NULL: 'NULL',
} as const;

export type Type = typeof Type[keyof typeof Type];
