import { describe, expect, it } from 'vitest';

import {
  HUBBLE_DISTANCE_GLY,
  MEAN_FREE_PATH_GLY,
  expectedCoverage,
  lineOfSight,
  makeSky,
  skyBrightness,
  visibleLimitGly,
} from './simulation';

const sky = makeSky(200, 100);
const forever = { sizeGly: Infinity, ageGyr: Infinity, expanding: false };

describe("Olbers' paradox toy model", () => {
  it('infinite + eternal + static: every line of sight hits a star, the sky is fully bright', () => {
    expect(skyBrightness(sky, forever)).toBe(1);
  });

  it('a finite age darkens the sky, matching the exact expectation 1 − e^(−ct/λ)', () => {
    const young = { ...forever, ageGyr: 13.8 };
    expect(visibleLimitGly(young)).toBe(13.8);
    const simulated = skyBrightness(sky, young);
    expect(simulated).toBeCloseTo(expectedCoverage(13.8), 2); // ≈ 0.129
    expect(simulated).toBeLessThan(0.2);
  });

  it('a finite size has the same effect as a finite age', () => {
    expect(skyBrightness(sky, { ...forever, sizeGly: 13.8 })).toBe(
      skyBrightness(sky, { ...forever, ageGyr: 13.8 }),
    );
  });

  it('distance alone does not dim a star surface in a static universe (the core of the paradox)', () => {
    expect(lineOfSight(1, 5800, forever).brightness).toBe(1);
    expect(lineOfSight(5000, 5800, forever).brightness).toBe(1);
  });

  it('expansion dims by (1+z)^4 and cools the colour to T/(1+z)', () => {
    const d = HUBBLE_DISTANCE_GLY * Math.log(2); // 1 + z = 2
    const { brightness, temperature } = lineOfSight(d, 6000, { ...forever, expanding: true });
    expect(brightness).toBeCloseTo(1 / 16);
    expect(temperature).toBeCloseTo(3000);
  });

  it('expansion alone already makes an eternal, infinite sky dark', () => {
    // Average of e^(−4d/D_H) over the exponential distribution = 1 / (1 + 4λ/D_H).
    const expected = 1 / (1 + (4 * MEAN_FREE_PATH_GLY) / HUBBLE_DISTANCE_GLY);
    expect(skyBrightness(sky, { ...forever, expanding: true })).toBeCloseTo(expected, 2);
  });

  it('the generated sky is reproducible', () => {
    expect(makeSky(10, 10).hitDistance).toEqual(makeSky(10, 10).hitDistance);
  });
});
