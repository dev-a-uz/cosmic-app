/**
 * The scale journey (spec 6.2): one continuous zoom from Earth (~10⁷ m across) to the Milky Way
 * (~10²¹ m). The zoom is logarithmic: each step of the slider multiplies the view width by the same
 * factor, so every scale gets equal time.
 *
 * Unit lengths, from their definitions (the same values as backend/app/astro/distance.py):
 *   1 AU = 149 597 870.7 km (exact), 1 ly = c × 1 Julian year = 9 460 730 472 580.8 km.
 */

export const M_PER_KM = 1e3;
export const M_PER_AU = 149_597_870.7e3;
export const M_PER_LY = 299_792_458 * 365.25 * 86_400;
export const M_PER_PC = M_PER_AU * (648_000 / Math.PI);

export const LOG_MIN = 7; // view width 10 000 km: Earth fills the screen
export const LOG_MAX = 21; // 10²¹ m ≈ 100 000 light-years: the Milky Way

export type ScaleUnit = 'km' | 'au' | 'ly';

/**
 * A "nice" scale-bar length close to `targetMeters`: 1, 2 or 5 × a power of ten, in the unit that
 * reads best (km below 0.1 AU, AU below 0.1 ly, light-years beyond).
 */
export function niceScale(targetMeters: number): {
  value: number;
  unit: ScaleUnit;
  meters: number;
} {
  const unit: ScaleUnit =
    targetMeters < 0.1 * M_PER_AU ? 'km' : targetMeters < 0.1 * M_PER_LY ? 'au' : 'ly';
  const per = unit === 'km' ? M_PER_KM : unit === 'au' ? M_PER_AU : M_PER_LY;
  const raw = targetMeters / per;
  const exp = Math.floor(Math.log10(raw));
  const mantissa = raw / 10 ** exp;
  const nice = mantissa >= 5 ? 5 : mantissa >= 2 ? 2 : 1;
  const value = nice * 10 ** exp;
  return { value, unit, meters: value * per };
}

/** Where the journey is, by view width (log10 metres): which caption to show. */
export const STOPS = [
  { key: 'earth', from: LOG_MIN },
  { key: 'moon', from: 8.7 }, // from 10^9 m wide the Moon's orbit (r = 384 400 km) fits
  { key: 'sun', from: 9.9 },
  { key: 'planets', from: 11.6 },
  { key: 'void', from: 13.6 },
  { key: 'nearest', from: 16.9 }, // ~8 ly wide: Proxima (4.2 ly) is on screen
  { key: 'neighbourhood', from: 17.8 },
  { key: 'milkyWay', from: 19.6 },
] as const;
export type StopKey = (typeof STOPS)[number]['key'];

export function stopAt(logWidth: number): StopKey {
  let key: StopKey = STOPS[0].key;
  for (const s of STOPS) if (logWidth >= s.from) key = s.key;
  return key;
}

/** Smooth 0→1 between a and b (for cross-fading layers as you zoom). */
export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
