import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LANGUAGE,
  type KeyValueStorage,
  STORAGE_KEY,
  isLanguage,
  loadLanguage,
  saveLanguage,
} from './language';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

const brokenStorage: KeyValueStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('isLanguage', () => {
  it('accepts only the supported codes', () => {
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('uz')).toBe(true);
    expect(isLanguage('ru')).toBe(true);
    expect(isLanguage('de')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});

describe('loadLanguage', () => {
  it('falls back to the default when nothing is saved', () => {
    expect(loadLanguage(memoryStorage())).toBe(DEFAULT_LANGUAGE);
  });

  it('returns a saved supported language', () => {
    expect(loadLanguage(memoryStorage({ [STORAGE_KEY]: 'ru' }))).toBe('ru');
  });

  it('ignores an unsupported saved value', () => {
    expect(loadLanguage(memoryStorage({ [STORAGE_KEY]: 'klingon' }))).toBe(DEFAULT_LANGUAGE);
  });

  it('survives missing or throwing storage', () => {
    expect(loadLanguage(undefined)).toBe(DEFAULT_LANGUAGE);
    expect(loadLanguage(brokenStorage)).toBe(DEFAULT_LANGUAGE);
  });
});

describe('saveLanguage', () => {
  it('round-trips through loadLanguage', () => {
    const storage = memoryStorage();
    saveLanguage(storage, 'uz');
    expect(loadLanguage(storage)).toBe('uz');
  });

  it('does not throw when storage fails', () => {
    expect(() => saveLanguage(brokenStorage, 'ru')).not.toThrow();
  });
});
