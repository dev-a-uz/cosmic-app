import { describe, expect, it } from 'vitest';

import { spherical } from '../../map/vectors';
import {
  bodiesFromEarth,
  bodiesFromPlanet,
  horizonMatrix,
  projectDome,
  sunFrom,
  toHorizontal,
} from './skyMath';

const TASHKENT = { lat: 41.31, lon: 69.28 };

describe('sky from a place on Earth', () => {
  it('Polaris stands at about the latitude above the northern horizon', () => {
    // Polaris (J2000 RA 37.95°, Dec +89.26°) is 0.74° from the pole, so its altitude is the
    // latitude ± 0.74°, whatever the time.
    for (const hour of [0, 6, 12, 18]) {
      const m = horizonMatrix(new Date(Date.UTC(2026, 11, 1, hour)), TASHKENT.lat, TASHKENT.lon);
      const h = toHorizontal(m, spherical(37.95, 89.26));
      expect(Math.abs(h.alt - TASHKENT.lat)).toBeLessThan(1.3); // 0.74° + 26 years of precession
      expect(h.az < 3 || h.az > 357).toBe(true); // due north
    }
  });

  it('the Sun is near the zenith-minus-latitude at noon on the equinox', () => {
    const sun = bodiesFromEarth(new Date('2026-03-20T07:15:00Z'), TASHKENT.lat, TASHKENT.lon).find(
      (b) => b.body === 'Sun',
    )!;
    expect(sun.alt).toBeCloseTo(90 - TASHKENT.lat, 0);
    expect(Math.abs(sun.az - 180)).toBeLessThan(8); // due south
  });

  it('the Sun is below the horizon at local midnight', () => {
    const sun = bodiesFromEarth(new Date('2026-12-01T19:00:00Z'), TASHKENT.lat, TASHKENT.lon).find(
      (b) => b.body === 'Sun',
    )!;
    expect(sun.alt).toBeLessThan(-30);
  });

  it('gives the Moon a phase', () => {
    const moon = bodiesFromEarth(new Date('2026-12-01T19:00:00Z'), TASHKENT.lat, TASHKENT.lon).find(
      (b) => b.body === 'Moon',
    )!;
    expect(moon.phase!.fraction).toBeGreaterThanOrEqual(0);
    expect(moon.phase!.fraction).toBeLessThanOrEqual(1);
  });
});

describe('dome projection', () => {
  it('zenith at the centre, horizon on the circle, north up, east on the left', () => {
    expect(projectDome({ alt: 90, az: 0 }, 100)).toEqual({ x: -0, y: -0 });
    const north = projectDome({ alt: 0, az: 0 }, 100);
    expect(north.x).toBeCloseTo(0);
    expect(north.y).toBeCloseTo(-100);
    const east = projectDome({ alt: 0, az: 90 }, 100);
    expect(east.x).toBeCloseTo(-100);
  });
});

describe('sky from another planet', () => {
  it('from Earth, the Sun is 1 AU away; from Mars about 1.4–1.7 AU', () => {
    const fromEarth = bodiesFromPlanet('Earth', new Date('2026-12-01T00:00:00Z'));
    expect(fromEarth.find((b) => b.body === 'Sun')!.distanceAu).toBeCloseTo(0.986, 2);
    const fromMars = bodiesFromPlanet('Mars', new Date('2026-12-01T00:00:00Z'));
    const sun = fromMars.find((b) => b.body === 'Sun')!.distanceAu;
    expect(sun).toBeGreaterThan(1.38);
    expect(sun).toBeLessThan(1.67);
    expect(fromMars.some((b) => b.body === 'Earth')).toBe(true);
    expect(fromMars.some((b) => b.body === 'Mars')).toBe(false);
  });

  it('matches the Earth–Mars distance recorded from JPL Horizons for 2026-12-01', () => {
    // backend/tests/fixtures/horizons_2026-12-01.json: geometric range 1.177556 AU.
    const mars = bodiesFromPlanet('Earth', new Date('2026-12-01T00:00:00Z')).find(
      (b) => b.body === 'Mars',
    )!;
    expect(mars.distanceAu).toBeCloseTo(1.17756, 3);
  });

  it('planets stay close to the ecliptic', () => {
    for (const b of bodiesFromPlanet('Jupiter', new Date('2026-12-01T00:00:00Z'))) {
      if (b.body !== 'Pluto') expect(Math.abs(b.lat)).toBeLessThan(8);
    }
  });

  it('the Sun from Neptune: 30× smaller, 900× fainter', () => {
    const s = sunFrom(30);
    expect(s.sizeRelativeToEarth).toBeCloseTo(1 / 30);
    expect(s.brightnessRelativeToEarth).toBeCloseTo(1 / 900);
    expect(s.magnitude).toBeCloseTo(-26.74 + 5 * Math.log10(30));
  });
});
