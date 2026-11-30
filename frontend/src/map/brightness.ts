/**
 * How bright a star looks from where the camera is, and how that's drawn.
 *
 * Physics (review item B6): from absolute magnitude M and the distance d to the camera,
 *
 *     m = M + 5 · log10(d / 10 pc)
 *
 * so when you fly to Betelgeuse, Betelgeuse blazes and the Sun becomes a faint dot. The same formula
 * runs in the shader (starShader.ts); this TypeScript copy is used for picking and labels, and is
 * what the unit tests check.
 *
 * Drawing (a display choice, not physics): magnitudes are already logarithmic, like human
 * perception of brightness, so point size and opacity are simple straight lines in m:
 *   - size:  grows by SIZE_PER_MAG pixels per magnitude brighter than the limit;
 *   - alpha: fades to 0 over the FADE_MAGS magnitudes just past the limit.
 * The limit ("exposure") rises as you zoom out, like a longer camera exposure, so the map stays
 * readable at every scale.
 */

export const MIN_DISTANCE_PC = 1e-6; // ~0.2 AU: avoids log(0) if the camera sits on a star
export const SIZE_PER_MAG = 1.25;
export const MIN_SIZE_PX = 1.0;
export const MAX_SIZE_PX = 16.0;
export const FADE_MAGS = 2.0;

export function apparentMagnitude(absoluteMag: number, distancePc: number): number {
  return absoluteMag + 5 * Math.log10(Math.max(distancePc, MIN_DISTANCE_PC) / 10);
}

/** Point size in CSS pixels for a star of apparent magnitude m, at a given limit. */
export function pointSize(m: number, limit: number): number {
  return Math.min(MAX_SIZE_PX, Math.max(MIN_SIZE_PX, MIN_SIZE_PX + (limit - m) * SIZE_PER_MAG));
}

/** Opacity 0…1: fully visible up to the limit, fading to 0 over FADE_MAGS past it. */
export function pointAlpha(m: number, limit: number): number {
  return Math.min(1, Math.max(0, (limit + FADE_MAGS - m) / FADE_MAGS));
}

/**
 * Magnitude limit for an orbit radius r (pc): 6.5 (naked eye) up close, +2.5 per factor of 10
 * zoomed out, capped at 12.
 */
export function magnitudeLimit(orbitRadiusPc: number): number {
  return Math.min(12, Math.max(6.5, 6.5 + 2.5 * Math.log10(Math.max(orbitRadiusPc, 1) / 2)));
}
