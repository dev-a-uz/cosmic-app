/**
 * Geometry for the to-scale size picture (spec 6.1, "Comparison").
 *
 * The problem: Betelgeuse is ~100,000× wider than Earth. No single picture shows both well. So the
 * picture is always *exactly* to scale, and you choose which object fills the frame. Bigger objects
 * then run off the edge (you see a curved horizon), and much smaller ones shrink to dots, with a
 * marker so they don't vanish. Clicking through the objects shows each neighbouring pair to scale:
 * Earth vs Jupiter, Jupiter vs the Sun, the Sun vs Betelgeuse.
 *
 * The temperature axis is logarithmic, because temperatures run from ~50 K (Neptune) to ~12,000 K
 * (Rigel): on a straight axis everything cool would pile up at the left.
 */

export interface SizedItem {
  id: string;
  radiusKm: number;
}

export interface Circle {
  id: string;
  /** Radius in picture units (the picture is `width` × `height`). */
  r: number;
  cx: number;
  cy: number;
  /** Smaller than a pixel at this scale: draw a marker instead. */
  tooSmall: boolean;
}

export const MIN_VISIBLE_R = 0.75;

/**
 * Lay circles out left to right, smallest first, centres on one horizontal line, scaled so that
 * `fitId` fills `fillFraction` of the height. Returns the scale too (picture units per km).
 *
 * Centres share a line (as in most size-comparison pictures) rather than sitting on a common
 * ground: then a circle far bigger than the picture shows, near the middle, an almost straight
 * vertical edge, a "wall" beside the smaller ones, instead of a thin sloping sliver in a corner.
 */
export function layoutCircles(
  items: SizedItem[],
  fitId: string,
  width: number,
  height: number,
  fillFraction = 0.8,
): { circles: Circle[]; unitsPerKm: number } {
  const fit = items.find((i) => i.id === fitId) ?? items[0];
  if (!fit) return { circles: [], unitsPerKm: 0 };
  const unitsPerKm = (height * fillFraction) / (2 * fit.radiusKm);
  const cy = height * 0.45;
  const gap = width * 0.04;
  const sorted = [...items].sort((a, b) => a.radiusKm - b.radiusKm);
  let cursor = gap;
  const circles = sorted.map((item) => {
    const r = item.radiusKm * unitsPerKm;
    const tooSmall = r < MIN_VISIBLE_R;
    // Each circle's left edge starts where the previous one ended, so nothing is ever covered.
    const cx = tooSmall ? cursor + 6 : cursor + r;
    cursor = (tooSmall ? cursor + 12 : cx + r) + gap;
    return { id: item.id, r, cx, cy, tooSmall };
  });
  return { circles, unitsPerKm };
}

export const T_AXIS_MIN = 30;
export const T_AXIS_MAX = 40_000;

/** Position (0…1) of a temperature on the logarithmic axis. */
export function temperaturePosition(kelvin: number): number {
  const t = Math.min(T_AXIS_MAX, Math.max(T_AXIS_MIN, kelvin));
  return Math.log(t / T_AXIS_MIN) / Math.log(T_AXIS_MAX / T_AXIS_MIN);
}
