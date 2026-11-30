import { INTL_LOCALE, type Language } from './language';

/**
 * Formats a number the way readers of `language` expect:
 * English "3.26", Russian and Uzbek "3,26"; thousands grouped per locale.
 */
export function formatNumber(value: number, language: Language, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(INTL_LOCALE[language], { maximumFractionDigits }).format(value);
}

/** Exactly `decimals` digits after the decimal point. */
export function formatFixed(value: number, language: Language, decimals: number): string {
  return new Intl.NumberFormat(INTL_LOCALE[language], {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** `digits` significant figures, for values with no known uncertainty (e.g. 152.7, 0.00257). */
export function formatSignificant(value: number, language: Language, digits = 3): string {
  return new Intl.NumberFormat(INTL_LOCALE[language], { maximumSignificantDigits: digits }).format(
    value,
  );
}

export interface Rounded {
  value: number;
  minus: number;
  plus: number;
  decimals: number;
  symmetric: boolean;
}

/**
 * Round a value to the precision its uncertainty allows: the error gets 1 significant figure
 * (2 if it starts with a 1 or 2, so 0.014 doesn't become 0.01), and the value is rounded to the
 * same decimal place. That's the usual convention in physics: "4.227 ± 0.014", not
 * "4.226794589 ± 0.014367".
 */
export function roundWithUncertainty(value: number, minus: number, plus: number): Rounded {
  const smallest = Math.min(minus, plus) > 0 ? Math.min(minus, plus) : Math.max(minus, plus);
  if (!(smallest > 0)) return { value, minus, plus, decimals: 0, symmetric: true };
  const exponent = Math.floor(Math.log10(smallest));
  const leading = Math.floor(smallest / 10 ** exponent);
  const place = leading <= 2 ? exponent - 1 : exponent; // the last kept decimal place, as a power of 10
  const decimals = Math.max(0, -place);
  const round = (x: number) => Math.round(x / 10 ** place) * 10 ** place;
  const m = round(minus);
  const p = round(plus);
  // Show "±" when the two sides agree to within 15% (after rounding), else "+p / −m".
  const symmetric = Math.abs(m - p) <= 0.15 * Math.max(m, p);
  return { value: round(value), minus: m, plus: p, decimals, symmetric };
}

/** "4.227 ± 0.014" or "11,904 +800 / −720" (numbers only; the unit is added by the caller). */
export function formatWithUncertainty(
  value: number,
  minus: number,
  plus: number,
  language: Language,
): string {
  const r = roundWithUncertainty(value, minus, plus);
  const fmt = (x: number) => formatFixed(x, language, r.decimals);
  return r.symmetric
    ? `${fmt(r.value)} ± ${fmt(Math.max(r.minus, r.plus))}`
    : `${fmt(r.value)} +${fmt(r.plus)} / −${fmt(r.minus)}`;
}

export type TimeUnit = 'seconds' | 'minutes' | 'hours' | 'days' | 'years';

/** Pick a readable unit for a light-travel time: "8.3 minutes", "4.23 years". */
export function travelTime(seconds: number): { value: number; unit: TimeUnit } {
  if (seconds < 120) return { value: seconds, unit: 'seconds' };
  if (seconds < 120 * 60) return { value: seconds / 60, unit: 'minutes' };
  if (seconds < 48 * 3600) return { value: seconds / 3600, unit: 'hours' };
  if (seconds < 730 * 86400) return { value: seconds / 86400, unit: 'days' };
  return { value: seconds / (365.25 * 86400), unit: 'years' };
}

/**
 * A (decimal, astronomical-numbering) year as people write it. Astronomical year 0 = 1 BCE, −1 =
 * 2 BCE, so BCE year = 1 − y.
 */
export function calendarYear(year: number): { year: number; bce: boolean } {
  const y = Math.floor(year);
  return y >= 1 ? { year: y, bce: false } : { year: 1 - y, bce: true };
}
