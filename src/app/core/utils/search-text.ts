export const MAX_ACCENT_SEARCH_LENGTH = 256;

/** Normalize text exclusively for case- and accent-insensitive user searches. */
export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-PT');
}
