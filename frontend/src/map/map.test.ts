import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';

import { apparentMagnitude, magnitudeLimit, pointAlpha, pointSize } from './brightness';
import { UNKNOWN_COLOR, bvToTemperature, starColors, temperatureToRgb } from './color';
import { pickStar } from './picking';
import { FLAG_SUN, buildStarFile, parseStarFile } from './starfile';

describe('star file', () => {
  it('round-trips through the binary format', () => {
    const buffer = buildStarFile([
      { xyz: [0, 0, 0], appMag: -26.7, absMag: 4.85, bv: 0.656, flags: FLAG_SUN },
      { xyz: [-0.495, 2.477, -0.758], appMag: -1.44, absMag: 1.45, bv: 0.009 },
      { xyz: [1, 2, 3], appMag: 9, absMag: NaN, bv: NaN },
    ]);
    const f = parseStarFile(buffer);
    expect(f.count).toBe(3);
    expect(Array.from(f.positions.slice(3, 6))).toEqual([
      Math.fround(-0.495),
      Math.fround(2.477),
      Math.fround(-0.758),
    ]);
    expect(f.apparentMag[1]).toBeCloseTo(-1.44, 5);
    expect(Number.isNaN(f.absoluteMag[2])).toBe(true);
    expect(f.flags[0]).toBe(FLAG_SUN);
    expect(buffer.byteLength % 4).toBe(0);
  });

  it('rejects other files', () => {
    expect(() => parseStarFile(new ArrayBuffer(16))).toThrow('Not a Cosmic App star file');
  });
});

describe('colour', () => {
  it('Ballesteros gives the Sun ≈ 5780 K', () => {
    // The Sun's B–V is ≈ 0.65 and its effective temperature 5772 K.
    expect(bvToTemperature(0.65)).toBeCloseTo(5778, -1);
  });

  it('hotter stars have smaller (bluer) B–V', () => {
    expect(bvToTemperature(-0.3)).toBeGreaterThan(bvToTemperature(0.0));
    expect(bvToTemperature(0.0)).toBeGreaterThan(bvToTemperature(1.5));
    expect(bvToTemperature(5)).toBe(bvToTemperature(2.0)); // clamped
  });

  it('blackbody colours: cool = red, ~6500 K ≈ white, hot = blue', () => {
    const [r3, g3, b3] = temperatureToRgb(3000);
    expect(r3).toBeCloseTo(1, 6);
    expect(b3).toBeLessThan(g3);
    const white = temperatureToRgb(6500);
    for (const c of white) expect(c).toBeGreaterThan(0.93); // D65 is close to a 6500 K blackbody
    const [r20, , b20] = temperatureToRgb(20000);
    expect(b20).toBeCloseTo(1, 6);
    expect(r20).toBeLessThan(0.8);
  });

  it('unknown B–V gets the neutral colour, not a guess', () => {
    const colors = starColors(new Float32Array([NaN, 0.65]));
    expect(Array.from(colors.slice(0, 3))).toEqual(UNKNOWN_COLOR.map(Math.fround));
    expect(colors[3]).toBeCloseTo(1, 6); // the Sun-like star: red channel brightest (slightly warm)
  });
});

describe('brightness', () => {
  it('distance modulus: at 10 pc, m = M', () => {
    expect(apparentMagnitude(4.85, 10)).toBeCloseTo(4.85);
    expect(apparentMagnitude(4.85, 100)).toBeCloseTo(9.85); // 10× farther = 5 mag fainter
  });

  it('the Sun seen from 1 AU is about −26.7', () => {
    expect(apparentMagnitude(4.83, 1 / 206264.806)).toBeCloseTo(-26.74, 1);
  });

  it('brighter stars are bigger and opaque; faint ones fade out', () => {
    expect(pointSize(0, 6.5)).toBeGreaterThan(pointSize(5, 6.5));
    expect(pointSize(-30, 6.5)).toBe(16);
    expect(pointAlpha(6, 6.5)).toBe(1);
    expect(pointAlpha(9, 6.5)).toBe(0);
  });

  it('exposure rises as you zoom out', () => {
    expect(magnitudeLimit(1)).toBe(6.5);
    expect(magnitudeLimit(200)).toBeGreaterThan(magnitudeLimit(20));
    expect(magnitudeLimit(1e6)).toBe(12);
  });
});

describe('picking', () => {
  const camera = new PerspectiveCamera(60, 1, 0.001, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const projView = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  // Star 0 at the centre of view, star 1 off to the side, star 2 behind the camera.
  const positions = new Float32Array([0, 0, 0, 3, 0, 0, 0, 0, 20]);
  const absoluteMag = new Float32Array([0, 0, -5]);
  const base = {
    width: 800,
    height: 800,
    projView,
    camera: [0, 0, 10] as [number, number, number],
    offset: [0, 0, 0] as [number, number, number],
    positions,
    absoluteMag,
    limit: 8,
    slop: 4,
  };

  it('finds the star under the pointer', () => {
    expect(pickStar({ ...base, x: 400, y: 400 })).toBe(0);
    expect(pickStar({ ...base, x: 402, y: 399 })).toBe(0);
  });

  it('returns null on empty sky and ignores stars behind the camera', () => {
    expect(pickStar({ ...base, x: 100, y: 700 })).toBeNull();
  });

  it('respects the floating-origin offset', () => {
    const shifted = { ...base, offset: [3, 0, 0] as [number, number, number] };
    expect(pickStar({ ...shifted, x: 400, y: 400 })).toBe(1);
  });
});
