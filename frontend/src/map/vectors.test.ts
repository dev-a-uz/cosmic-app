import { describe, expect, it } from 'vitest';

import { GALACTIC_CENTRE, NORTH_GALACTIC_POLE } from './skyBackground';
import { dot, length, spherical, toRaDec } from './vectors';

describe('vectors', () => {
  it('spherical and toRaDec are inverses', () => {
    for (const [ra, dec] of [
      [0, 0],
      [101.287, -16.716],
      [359.5, 89],
      [266.4, -28.9],
    ] as const) {
      const back = toRaDec(spherical(ra, dec));
      expect(back.ra).toBeCloseTo(ra, 9);
      expect(back.dec).toBeCloseTo(dec, 9);
    }
  });

  it('returns unit vectors', () => {
    expect(length(spherical(123, -45))).toBeCloseTo(1, 12);
  });

  it('the galactic centre lies in the galactic plane (90° from the pole)', () => {
    // A check that the two IAU constants are consistent with each other.
    expect(dot(NORTH_GALACTIC_POLE, GALACTIC_CENTRE)).toBeCloseTo(0, 4);
  });
});
