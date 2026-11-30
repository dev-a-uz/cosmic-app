import { describe, expect, it } from 'vitest';

import { MIN_VISIBLE_R, layoutCircles, temperaturePosition } from './scale';

// Radii in km: Earth 6378, Jupiter 71492 (NASA fact sheet halves), Sun 695700, Betelgeuse 764 R☉.
const ITEMS = [
  { id: 'betelgeuse', radiusKm: 764 * 695_700 },
  { id: 'earth', radiusKm: 6378 },
  { id: 'sun', radiusKm: 695_700 },
  { id: 'jupiter', radiusKm: 71_492 },
];

describe('to-scale circles', () => {
  it('the chosen object fills 80% of the height', () => {
    const { circles } = layoutCircles(ITEMS, 'sun', 1000, 300);
    const sun = circles.find((c) => c.id === 'sun')!;
    expect(2 * sun.r).toBeCloseTo(240);
  });

  it('keeps every ratio exact', () => {
    const { circles } = layoutCircles(ITEMS, 'jupiter', 1000, 300);
    const r = Object.fromEntries(circles.map((c) => [c.id, c.r]));
    expect(r.jupiter! / r.earth!).toBeCloseTo(71_492 / 6378, 6);
    expect(r.betelgeuse! / r.sun!).toBeCloseTo(764, 6);
  });

  it('orders smallest to largest, left to right, centres on one line', () => {
    const { circles } = layoutCircles(ITEMS, 'sun', 1000, 300);
    expect(circles.map((c) => c.id)).toEqual(['earth', 'jupiter', 'sun', 'betelgeuse']);
    for (let i = 1; i < circles.length; i++)
      expect(circles[i]!.cx).toBeGreaterThan(circles[i - 1]!.cx);
    for (const c of circles) expect(c.cy).toBeCloseTo(300 * 0.45);
  });

  it('flags objects too small to see at this scale', () => {
    const { circles } = layoutCircles(ITEMS, 'betelgeuse', 1000, 300);
    const earth = circles.find((c) => c.id === 'earth')!;
    expect(earth.r).toBeLessThan(MIN_VISIBLE_R);
    expect(earth.tooSmall).toBe(true);
  });

  it('handles an empty list', () => {
    expect(layoutCircles([], 'x', 100, 100).circles).toEqual([]);
  });
});

describe('temperature axis', () => {
  it('is logarithmic: each factor of 10 takes the same width', () => {
    const a = temperaturePosition(100) - temperaturePosition(10 * 3);
    const b = temperaturePosition(1000) - temperaturePosition(100 * 3);
    expect(a).toBeCloseTo(b);
    expect(temperaturePosition(30)).toBe(0);
    expect(temperaturePosition(40_000)).toBe(1);
    expect(temperaturePosition(1e6)).toBe(1); // clamped
  });
});

describe('giants', () => {
  it('a giant starts after the smaller objects: it never covers them', () => {
    const { circles } = layoutCircles(ITEMS, 'sun', 1000, 300);
    const sun = circles.find((c) => c.id === 'sun')!;
    const betelgeuse = circles.find((c) => c.id === 'betelgeuse')!;
    const edge = betelgeuse.cx - betelgeuse.r; // its left edge, at the centre line
    expect(edge).toBeGreaterThan(sun.cx + sun.r); // after the Sun: it doesn't cover it
    expect(edge).toBeLessThan(1000); // and inside the picture: you can see it
  });
});
