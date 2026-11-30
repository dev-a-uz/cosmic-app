import { describe, expect, it } from 'vitest';

import {
  calendarYear,
  formatNumber,
  formatSignificant,
  formatWithUncertainty,
  roundWithUncertainty,
  travelTime,
} from './format';

describe('formatNumber', () => {
  it('uses a decimal point in English and a decimal comma in Russian and Uzbek', () => {
    expect(formatNumber(3.26156, 'en', 5)).toBe('3.26156');
    expect(formatNumber(3.26156, 'ru', 5)).toBe('3,26156');
    expect(formatNumber(3.26156, 'uz', 5)).toBe('3,26156');
  });

  it('rounds to the requested number of digits', () => {
    expect(formatNumber(4.2465, 'en', 2)).toBe('4.25');
  });

  it('groups thousands in English', () => {
    expect(formatNumber(206264.806, 'en', 3)).toBe('206,264.806');
  });
});

describe('uncertainty rounding', () => {
  it('Proxima: 4.2268 ± 0.0143 ly → "4.227 ± 0.014"', () => {
    expect(formatWithUncertainty(4.226794, 0.014367, 0.014236, 'en')).toBe('4.227 ± 0.014');
  });

  it('keeps one significant figure when the error starts with 3–9', () => {
    expect(formatWithUncertainty(264.55, 4.1, 4.3, 'en')).toBe('265 ± 4');
    // Betelgeuse: error starts with 1 → two figures, and 1/p makes it lopsided.
    expect(formatWithUncertainty(152.67, 17.4, 21.9, 'en')).toBe('153 +22 / −17');
    expect(roundWithUncertainty(2.6371, 0.0109, 0.011).decimals).toBe(3);
  });

  it('shows asymmetric errors separately', () => {
    expect(formatWithUncertainty(11903.9, 719.4, 905.2, 'en')).toBe('11,900 +900 / −700');
  });

  it('formats per locale', () => {
    expect(formatWithUncertainty(4.226794, 0.014367, 0.014236, 'ru')).toBe('4,227 ± 0,014');
  });

  it('zero uncertainty (planet positions) does not crash', () => {
    expect(roundWithUncertainty(1.17758, 0, 0).value).toBe(1.17758);
  });
});

describe('significant figures', () => {
  it('keeps three by default', () => {
    expect(formatSignificant(152.67175, 'en')).toBe('153');
    expect(formatSignificant(0.0025695, 'en')).toBe('0.00257');
  });
});

describe('light travel time', () => {
  it('chooses a readable unit', () => {
    expect(travelTime(1.28).unit).toBe('seconds'); // Earth–Moon
    expect(travelTime(499).unit).toBe('minutes'); // Sun–Earth, 8.3 min
    expect(travelTime(499).value).toBeCloseTo(8.32, 2);
    expect(travelTime(4.2268 * 365.25 * 86400)).toEqual({ value: 4.2268, unit: 'years' });
  });

  it('turns astronomical years into BCE', () => {
    expect(calendarYear(1528.4)).toEqual({ year: 1528, bce: false });
    expect(calendarYear(0.5)).toEqual({ year: 1, bce: true });
    expect(calendarYear(-499.2)).toEqual({ year: 501, bce: true });
  });
});
