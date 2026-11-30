/**
 * Toy model for Olbers' paradox ("why is the night sky dark?"), spec 6.2.
 *
 * Picture the sky as a grid of directions (one per pixel). Along each direction we look out until
 * the line of sight hits the surface of a star.
 *
 * 1. Where is the first star? In a universe with stars spread evenly at random, the distance to the
 *    first one along a line of sight follows an exponential distribution with mean λ (the "mean
 *    free path"): d = −λ · ln(1 − u), with u uniform in [0, 1). Same maths as the distance a gas
 *    molecule flies before a collision.
 *
 * 2. How bright is it? This is the heart of the paradox: a star's *surface* looks equally bright at
 *    any distance. Twice as far, 4× less light arrives, but the star also covers 4× less sky, so
 *    brightness per patch of sky is the same. A line of sight that ends on a star is as bright as a
 *    star's surface, however far away.
 *
 *    So in an infinite, eternal, static universe EVERY line of sight eventually hits a star, and the
 *    whole sky should blaze like the surface of the Sun. It doesn't. Why?
 *
 * 3. A finite age (the real answer, part 1): light travels at c. If the universe is t years old,
 *    we can only see out to about c·t. Lines of sight whose first star lies farther away still show
 *    darkness, because that starlight hasn't arrived yet. (A finite size has the same effect.)
 *
 * 4. Expansion (part 2): light from far away is redshifted by a factor (1 + z). A blackbody stays a
 *    blackbody, but its colour temperature drops to T / (1 + z), and its surface brightness drops
 *    by (1 + z)⁴ ("Tolman dimming"). Distant starlight fades and reddens.
 *
 * Simplifications, stated honestly in the page text:
 * - Stars here are packed far more densely than in the real universe (λ = 100 billion light-years),
 *   so the effect appears at a visible scale. In the real universe a line of sight would have to
 *   run unimaginably farther than the observable universe before hitting a star.
 * - In the toy model 1 + z = e^(d / D_H), with D_H ≈ 14.4 billion light-years (c / H₀, the Hubble
 *   distance). That's the redshift–distance relation of a steadily expanding (de Sitter) universe,
 *   not the exact one for ours, but it behaves the right way: small z nearby, growing fast far away.
 * - "Sees out to c·t" ignores that space stretched while the light travelled.
 */

export const MEAN_FREE_PATH_GLY = 100; // toy value; see the comment above
export const HUBBLE_DISTANCE_GLY = 14.4; // c / H0, for H0 ≈ 68 km/s/Mpc

export interface Sky {
  width: number;
  height: number;
  /** Distance (billions of light-years) to the first star along each line of sight. */
  hitDistance: Float32Array;
  /** That star's surface temperature (K): sets its colour. */
  temperature: Float32Array;
}

export interface Universe {
  sizeGly: number; // Infinity = goes on forever
  ageGyr: number; // Infinity = has always existed
  expanding: boolean;
}

/** Small, seedable random-number generator (mulberry32), so the sky looks the same every time. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSky(width: number, height: number, seed = 1823): Sky {
  const random = rng(seed); // 1823: the year Olbers published
  const n = width * height;
  const hitDistance = new Float32Array(n);
  const temperature = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    hitDistance[i] = -MEAN_FREE_PATH_GLY * Math.log(1 - random());
    // A spread of star types, from cool red dwarfs to hot blue stars (illustrative).
    temperature[i] = 3000 + 9000 * random() ** 2;
  }
  return { width, height, hitDistance, temperature };
}

/** How far we can see: the smaller of the universe's size and the distance light has travelled. */
export function visibleLimitGly(u: Universe): number {
  return Math.min(u.sizeGly, u.ageGyr); // c × (age in Gyr) = age in Gly
}

/** One line of sight: brightness relative to a star's surface (0…1) and the colour temperature. */
export function lineOfSight(distanceGly: number, temperatureK: number, u: Universe) {
  if (distanceGly > visibleLimitGly(u)) return { brightness: 0, temperature: temperatureK };
  if (!u.expanding) return { brightness: 1, temperature: temperatureK };
  const onePlusZ = Math.exp(distanceGly / HUBBLE_DISTANCE_GLY);
  return { brightness: onePlusZ ** -4, temperature: temperatureK / onePlusZ };
}

/** Average sky brightness, as a fraction of a star's surface brightness (1 = sky as bright as the Sun's surface). */
export function skyBrightness(sky: Sky, u: Universe): number {
  let total = 0;
  for (let i = 0; i < sky.hitDistance.length; i++) {
    total += lineOfSight(sky.hitDistance[i]!, sky.temperature[i]!, u).brightness;
  }
  return total / sky.hitDistance.length;
}

/** Exact expectation for a static universe: fraction of lines of sight that reach a star. */
export function expectedCoverage(limitGly: number): number {
  return Number.isFinite(limitGly) ? 1 - Math.exp(-limitGly / MEAN_FREE_PATH_GLY) : 1;
}
