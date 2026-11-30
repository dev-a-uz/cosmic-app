/**
 * Guards against a translation drifting out of sync: every locale must have the same keys, no empty
 * strings, and the same {{placeholders}}.
 *
 * Plural forms are the one allowed difference: i18next picks `key_one`, `key_few`, `key_many`,
 * `key_other` by the language's plural rules, and Russian needs more forms than English or Uzbek.
 * So keys are compared after removing the plural suffix, and each language must have its own
 * required forms (from Intl.PluralRules).
 */
import { describe, expect, it } from 'vitest';

import en from './en.json';
import ru from './ru.json';
import uz from './uz.json';

type Tree = { [key: string]: string | Tree };
const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
const baseKeys = (m: Map<string, string>) =>
  [...new Set([...m.keys()].map((k) => k.replace(PLURAL, '')))].sort();

const locales = { en: flatten(en), uz: flatten(uz), ru: flatten(ru) };
const reference = locales.en;

describe.each(Object.entries(locales))('%s locale', (lang, strings) => {
  it('has the same keys as English (ignoring plural forms)', () => {
    expect(baseKeys(strings)).toEqual(baseKeys(reference));
  });

  it('has every plural form its language needs', () => {
    const needed = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    const plural = new Set(
      [...strings.keys()].filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, '')),
    );
    for (const base of plural)
      for (const form of needed)
        expect(strings.has(`${base}_${form}`), `${base}_${form}`).toBe(true);
  });

  it('has no empty strings', () => {
    for (const [key, value] of strings) expect(value.trim(), key).not.toBe('');
  });

  it('uses the same placeholders as English', () => {
    for (const [key, value] of strings) {
      const enKey = reference.has(key) ? key : `${key.replace(PLURAL, '')}_other`;
      expect(placeholders(value), key).toEqual(placeholders(reference.get(enKey) ?? ''));
    }
  });
});
