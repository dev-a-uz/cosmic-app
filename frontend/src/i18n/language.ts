/**
 * Which UI languages exist, and how the chosen one is remembered between visits.
 *
 * Kept free of React and i18next so it can be unit-tested with a fake storage object.
 */

export const SUPPORTED_LANGUAGES = ['en', 'uz', 'ru'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'en';
export const STORAGE_KEY = 'cosmic-app.language';

/**
 * BCP 47 locale tags for Intl number and date formatting.
 * Uzbek is written in both Latin and Cyrillic script, so we name the script explicitly.
 */
export const INTL_LOCALE: Record<Language, string> = {
  en: 'en',
  uz: 'uz-Latn-UZ',
  ru: 'ru-RU',
};

/** The two methods of the Web Storage API we need. `localStorage` satisfies it; so does a test fake. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Returns `window.localStorage`, or undefined when it is missing or blocked.
 * Even *reading* the property throws in some private-browsing modes, hence the try/catch.
 */
export function browserStorage(): KeyValueStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The saved language, or the default if nothing valid is saved or storage is unavailable. */
export function loadLanguage(storage: KeyValueStorage | undefined): Language {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    return isLanguage(saved) ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** Saves the language. Failing to save (quota, blocked storage) must never break the UI. */
export function saveLanguage(storage: KeyValueStorage | undefined, language: Language): void {
  try {
    storage?.setItem(STORAGE_KEY, language);
  } catch {
    // Not remembering the language is acceptable; crashing is not.
  }
}
