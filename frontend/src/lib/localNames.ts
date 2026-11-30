/**
 * Object names in the reader's language: "Бетельгейзе" with the Russian interface, "Betelgeyze"
 * with Uzbek, "Betelgeuse" with English.
 *
 * Only reviewed names are translated (data-pipeline/curated/localized_names.csv → the static file
 * names-localized.json, ~4 KB). Every other object keeps its official name, which is also what
 * the API returns, so nothing breaks if the file is missing: names just stay official.
 */
import { useQuery } from '@tanstack/react-query';

import { useLanguage } from '../features/navigation';
import type { Language } from '../i18n/language';

/** One row of names-localized.json. `index` = position in stars.bin, for stars on the map. */
export interface LocalNameRow {
  id: string;
  ru?: string;
  uz?: string;
  index?: number;
}

type Translations = Partial<Record<Exclude<Language, 'en'>, string>>;

export interface LocalNames {
  byId: Map<string, Translations>;
  byIndex: Map<number, Translations>;
}

export const NO_LOCAL_NAMES: LocalNames = { byId: new Map(), byIndex: new Map() };

export function indexLocalNames(rows: LocalNameRow[]): LocalNames {
  const names: LocalNames = { byId: new Map(), byIndex: new Map() };
  for (const { id, index, ...translations } of rows) {
    names.byId.set(id, translations);
    if (index !== undefined) names.byIndex.set(index, translations);
  }
  return names;
}

/** The name to show: the translation for this language if there is one, else the official name. */
export function pickName(
  translations: Translations | undefined,
  language: Language,
  official: string,
): string {
  if (language === 'en') return official;
  return translations?.[language] ?? official;
}

async function loadLocalNames(): Promise<LocalNames> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/names-localized.json`);
  if (!response.ok) return NO_LOCAL_NAMES; // older data release: official names everywhere
  return indexLocalNames((await response.json()) as LocalNameRow[]);
}

function useLocalNames(): LocalNames {
  const query = useQuery({
    queryKey: ['local-names'],
    queryFn: loadLocalNames,
    staleTime: Infinity,
    retry: 1,
  });
  return query.data ?? NO_LOCAL_NAMES;
}

/** `nameOf(id, officialName)`: an object's name in the current language. */
export function useNameOf() {
  const names = useLocalNames();
  const language = useLanguage();
  return (id: string | null | undefined, official: string) =>
    pickName(id ? names.byId.get(id) : undefined, language, official);
}

/** `nameAt(index, officialName)`: a map star's name in the current language, by stars.bin index. */
export function useNameAt() {
  const names = useLocalNames();
  const language = useLanguage();
  return (index: number, official: string) =>
    pickName(names.byIndex.get(index), language, official);
}
