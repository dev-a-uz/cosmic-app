/**
 * Star colour: B–V colour index → temperature → the colour a blackbody of that temperature looks
 * on screen. Spec 6.1: "convert B–V → temperature with Ballesteros' formula, then temperature → RGB".
 *
 * Step 1 — B–V → temperature (Ballesteros 2012, EPL 97, 34008). Derived by treating a star as a
 * blackbody and passing its light through the B and V filters:
 *
 *     T = 4600 K · ( 1 / (0.92·(B−V) + 1.7)  +  1 / (0.92·(B−V) + 0.62) )
 *
 * Step 2 — temperature → colour. Planck's law gives how much light a blackbody emits at each
 * wavelength. The eye's response is described by the CIE 1931 colour-matching functions x̄, ȳ, z̄.
 * Summing (Planck × CMF) over the visible range gives the colour as XYZ, which a fixed matrix turns
 * into the sRGB colours a screen shows. We do this once for 256 temperatures (a lookup table), not
 * per star per frame.
 *
 * Honest limits: real stars aren't perfect blackbodies, and interstellar dust reddens distant stars
 * (we don't correct for it). The colours are therefore approximate but physically motivated. Star
 * colours are pale in reality; we don't exaggerate them.
 */

/** Ballesteros' formula. B–V is clamped to −0.4…2.0, the range of normal stars; outside it
 *  (rare, peculiar objects) the blackbody assumption breaks down anyway. */
export function bvToTemperature(bv: number): number {
  const x = Math.min(2.0, Math.max(-0.4, bv));
  return 4600 * (1 / (0.92 * x + 1.7) + 1 / (0.92 * x + 0.62));
}

/** Piecewise Gaussian used by the CIE fit below: width σ1 left of the peak, σ2 right of it. */
function g(x: number, mu: number, s1: number, s2: number): number {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
}

/**
 * CIE 1931 2° colour-matching functions, analytic multi-lobe fit from Wyman, Sloan & Shirley 2013,
 * "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT 2(2). Accurate
 * to about 1% of the tabulated CIE data: plenty for star colours, and 3 lines instead of a table.
 */
export function cieXyz(lambdaNm: number): [number, number, number] {
  const x =
    1.056 * g(lambdaNm, 599.8, 37.9, 31.0) +
    0.362 * g(lambdaNm, 442.0, 16.0, 26.7) -
    0.065 * g(lambdaNm, 501.1, 20.4, 26.2);
  const y = 0.821 * g(lambdaNm, 568.8, 46.9, 40.5) + 0.286 * g(lambdaNm, 530.9, 16.3, 31.1);
  const z = 1.217 * g(lambdaNm, 437.0, 11.8, 36.0) + 0.681 * g(lambdaNm, 459.0, 26.0, 13.8);
  return [x, y, z];
}

/** Second radiation constant c₂ = h·c / k_B, in nm·K. */
const C2_NM_K = 1.438_776_877e7;

/** Planck's law, up to a constant factor (which cancels when we normalise the colour). */
function planck(lambdaNm: number, temperatureK: number): number {
  return 1 / (lambdaNm ** 5 * (Math.exp(C2_NM_K / (lambdaNm * temperatureK)) - 1));
}

/** sRGB transfer curve: linear light → the encoded values screens expect. */
function srgbEncode(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** Colour of a blackbody, as sRGB in 0…1, scaled so the brightest channel is 1. */
export function temperatureToRgb(temperatureK: number): [number, number, number] {
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let lambda = 380; lambda <= 780; lambda += 5) {
    const p = planck(lambda, temperatureK);
    const [x, y, z] = cieXyz(lambda);
    X += p * x;
    Y += p * y;
    Z += p * z;
  }
  // XYZ → linear sRGB (IEC 61966-2-1 matrix, D65 white point).
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let gr = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  // Very red/blue blackbodies fall slightly outside what a screen can show: clip, then normalise.
  r = Math.max(r, 0);
  gr = Math.max(gr, 0);
  b = Math.max(b, 0);
  const max = Math.max(r, gr, b) || 1;
  return [srgbEncode(r / max), srgbEncode(gr / max), srgbEncode(b / max)];
}

// Lookup table: 256 temperatures, evenly spaced in log(T) from 1,500 K to 40,000 K.
const LUT_SIZE = 256;
const T_MIN = 1500;
const T_MAX = 40000;
let lut: Float32Array | null = null;

function lookupTable(): Float32Array {
  if (lut) return lut;
  lut = new Float32Array(LUT_SIZE * 3);
  for (let i = 0; i < LUT_SIZE; i++) {
    const t = T_MIN * (T_MAX / T_MIN) ** (i / (LUT_SIZE - 1));
    lut.set(temperatureToRgb(t), i * 3);
  }
  return lut;
}

/** Neutral colour for stars with no B–V measurement. We don't guess a temperature. */
export const UNKNOWN_COLOR: [number, number, number] = [0.85, 0.85, 0.85];

/** Per-star sRGB colours (3 floats per star) for the map, from B–V values (NaN = unknown). */
export function starColors(colorBv: Float32Array): Float32Array {
  const table = lookupTable();
  const out = new Float32Array(colorBv.length * 3);
  const logRange = Math.log(T_MAX / T_MIN);
  for (let i = 0; i < colorBv.length; i++) {
    const bv = colorBv[i]!;
    if (Number.isNaN(bv)) {
      out.set(UNKNOWN_COLOR, i * 3);
      continue;
    }
    const t = Math.min(T_MAX, Math.max(T_MIN, bvToTemperature(bv)));
    const k = Math.round((Math.log(t / T_MIN) / logRange) * (LUT_SIZE - 1)) * 3;
    out[i * 3] = table[k]!;
    out[i * 3 + 1] = table[k + 1]!;
    out[i * 3 + 2] = table[k + 2]!;
  }
  return out;
}
