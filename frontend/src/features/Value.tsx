/**
 * Shared bits for showing numbers honestly: every value can reveal its source (spec 6.1: "every
 * number has a tooltip showing its source"), and unknown values say "unknown" instead of 0.
 *
 * A plain `title` tooltip doesn't work on phones, so the source sits behind a small ⓘ button that
 * toggles a line of text (works with touch, mouse and keyboard).
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DistanceResponse } from '../lib/api';
import { calendarYear, formatSignificant, formatWithUncertainty, travelTime } from '../i18n/format';
import { useLanguage } from './navigation';

export function Row({
  label,
  source,
  children,
}: {
  label: string;
  source?: string | null;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [showSource, setShowSource] = useState(false);
  return (
    <div className="border-b border-slate-800 py-2 last:border-0">
      <div className="flex items-start justify-between gap-3">
        <dt className="text-xs text-slate-400">{label}</dt>
        <dd className="flex items-start gap-1.5 text-right text-sm text-slate-100">
          <span>{children}</span>
          {source && (
            <button
              type="button"
              aria-label={t('panel.showSource')}
              aria-expanded={showSource}
              onClick={() => setShowSource((s) => !s)}
              className="-my-1 rounded-full px-1 text-xs text-sky-300 hover:text-sky-200 focus-visible:outline-2 focus-visible:outline-sky-300"
            >
              ⓘ
            </button>
          )}
        </dd>
      </div>
      {showSource && source && (
        <p className="mt-1 text-right text-xs text-slate-400">{t('panel.source', { source })}</p>
      )}
    </div>
  );
}

export function Unknown() {
  const { t } = useTranslation();
  return <span className="text-slate-400 italic">{t('panel.unknown')}</span>;
}

/** "4.227 ± 0.014 ly", or "152.7 ly (uncertainty unknown)". */
export function DistanceValue({ d }: { d: DistanceResponse }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const unit = t(`units.${d.unit}`);
  if (d.uncertainty) {
    return (
      <>
        ≈ {formatWithUncertainty(d.value, d.uncertainty.minus, d.uncertainty.plus, lang)} {unit}
      </>
    );
  }
  return (
    <>
      ≈ {formatSignificant(d.value, lang, 4)} {unit}{' '}
      <span className="text-xs text-slate-400">({t('panel.uncertaintyUnknown')})</span>
    </>
  );
}

/** "The light you see now left it in 1528." or, nearby, "Light takes 8.3 minutes to get here." */
/** "Left it in year X" only makes sense when you are at one end (the Sun or Earth); between two
 * other objects we say how long light takes to cross the gap. */
const OBSERVER_IDS = new Set(['star:sol', 'planet:sol:earth']);

export function LightTravel({ d }: { d: DistanceResponse }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const travel = travelTime(d.light_travel.seconds);
  const fromHere = OBSERVER_IDS.has(d.a.id) || OBSERVER_IDS.has(d.b.id);
  // Don't claim more precision than the distance has: 2 figures when there's an uncertainty.
  const digits = d.uncertainty && d.uncertainty.plus > 0 ? 2 : 3;
  if (!fromHere) {
    const value = formatSignificant(travel.value, lang, digits);
    return (
      <>
        {t('distance.lightBetween', {
          time: t(`time.${travel.unit}`, { count: travel.value, value }),
        })}
      </>
    );
  }
  if (travel.unit !== 'years' || travel.value < 2) {
    const value = formatSignificant(travel.value, lang, 3);
    return (
      <>
        {t('panel.lightTakes', { time: t(`time.${travel.unit}`, { count: travel.value, value }) })}
      </>
    );
  }
  const year = calendarYear(d.light_travel.departed_year);
  const label = year.bce ? t('time.bce', { year: year.year }) : String(year.year);
  return <>{t('panel.lightLeft', { year: label })}</>;
}
