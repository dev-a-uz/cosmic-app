/**
 * i18next setup. Imported once, for its side effect, from main.tsx.
 *
 * All UI text lives in src/locales/{en,uz,ru}.json. Components get strings with
 * `const { t } = useTranslation()` and never contain hard-coded text.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from '../locales/en.json';
import ru from '../locales/ru.json';
import uz from '../locales/uz.json';
import {
  DEFAULT_LANGUAGE,
  browserStorage,
  isLanguage,
  loadLanguage,
  saveLanguage,
} from './language';

const storage = browserStorage();
const initialLanguage = loadLanguage(storage);

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    uz: { translation: uz },
    ru: { translation: ru },
  },
  lng: initialLanguage,
  fallbackLng: DEFAULT_LANGUAGE,
  // React already escapes text it renders, so i18next must not escape it a second time.
  interpolation: { escapeValue: false },
});

// Keep <html lang> correct for screen readers and browser hyphenation, and remember the choice.
document.documentElement.lang = initialLanguage;
i18n.on('languageChanged', (language) => {
  if (!isLanguage(language)) return;
  document.documentElement.lang = language;
  saveLanguage(storage, language);
});

export default i18n;
