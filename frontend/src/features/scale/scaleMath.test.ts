import { describe, expect, it } from 'vitest';

import { M_PER_AU, M_PER_LY, M_PER_PC, niceScale, smoothstep, stopAt } from './scaleMath';

describe('units', () => {
  it('match their definitions', () => {
    expect(M_PER_LY).toBeCloseTo(9.4607304725808e15, -2);
    expect(M_PER_PC / M_PER_LY).toBeCloseTo(3.26156, 5);
    expect(M_PER_PC / M_PER_AU).toBeCloseTo(206264.806, 3);
  });
});

describe('scale bar', () => {
  it('picks 1, 2 or 5 of a readable unit', () => {
    expect(niceScale(3_000e3)).toMatchObject({ value: 2000, unit: 'km' });
    expect(niceScale(7e3)).toMatchObject({ value: 5, unit: 'km' });
    expect(niceScale(3 * M_PER_AU)).toMatchObject({ value: 2, unit: 'au' });
    expect(niceScale(1.2 * M_PER_LY)).toMatchObject({ value: 1, unit: 'ly' });
    expect(niceScale(60_000 * M_PER_LY)).toMatchObject({ value: 50000, unit: 'ly' });
  });

  it('never makes the bar longer than asked', () => {
    for (const x of [1.1e7, 3.3e9, 7.7e12, 2.2e16, 4.4e20]) {
      const s = niceScale(x);
      expect(s.meters).toBeLessThanOrEqual(x * 1.0000001);
      expect(s.meters).toBeGreaterThan(x / 5.0000001);
    }
  });
});

describe('journey stops', () => {
  it('captions follow the zoom', () => {
    expect(stopAt(7)).toBe('earth');
    expect(stopAt(9)).toBe('moon');
    expect(stopAt(12.5)).toBe('planets');
    expect(stopAt(17)).toBe('nearest');
    expect(stopAt(21)).toBe('milkyWay');
  });

  it('smoothstep fades between two points', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });
});
