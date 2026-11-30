import { useTranslation } from 'react-i18next';

import { SUPPORTED_LANGUAGES } from '../i18n/language';

/** Short visible labels; the full language name is the accessible name. */
const SHORT_LABEL = { en: 'EN', uz: 'OʻZ', ru: 'RU' } as const;

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const current = i18n.resolvedLanguage;

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className="flex rounded-full border border-slate-700 p-0.5 text-xs"
    >
      {SUPPORTED_LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-label={t(`language.${code}`)}
          aria-pressed={current === code}
          onClick={() => void i18n.changeLanguage(code)}
          className={`rounded-full px-3 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-sky-300 ${
            current === code ? 'bg-slate-100 text-slate-900' : 'text-slate-300 hover:text-white'
          }`}
        >
          {SHORT_LABEL[code]}
        </button>
      ))}
    </div>
  );
}
