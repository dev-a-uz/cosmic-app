/**
 * Sky positions for the "Sky above you" and "Sky from a planet" views (spec 6.2).
 *
 * Sun, Moon and planets: astronomy-engine (Don Cross), a compact implementation of the VSOP87
 * planetary theory and a lunar model, accurate to about an arcminute: plenty for a sky chart, and
 * fast enough to recompute every frame while you drag the time slider (spec 6.2 asks for exactly this).
 *
 * Stars: our own catalogue (stars.bin), as directions from the Sun. Seen from Earth or another
 * planet, the stars' directions are the same: even Proxima shifts by less than 1″ when you move
 * 1 AU, so planets' own positions don't matter for the star field.
 *
 * Coordinate frames:
 *   EQJ  equatorial J2000 (= our star coordinates, ICRS axes)
 *   HOR  horizontal: x = north, y = west, z = zenith, for an observer on Earth at a time
 *   ECL  ecliptic J2000: the plane of Earth's orbit, where all planets roughly lie
 */
import * as Astronomy from 'astronomy-engine';

import type { StarData } from '../../map/useStarData';
import { type Vec3, length } from '../../map/vectors';

const RAD = Math.PI / 180;

export const PLANETS = [
  'Mercury',
  'Venus',
  'Earth',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Pluto',
] as const;
export type Planet = (typeof PLANETS)[number];

/** Our object id for each body (for links to their details). */
export const BODY_ID: Record<string, string> = {
  Sun: 'star:sol',
  Moon: 'moon:earth:moon',
  Mercury: 'planet:sol:mercury',
  Venus: 'planet:sol:venus',
  Earth: 'planet:sol:earth',
  Mars: 'planet:sol:mars',
  Jupiter: 'planet:sol:jupiter',
  Saturn: 'planet:sol:saturn',
  Uranus: 'planet:sol:uranus',
  Neptune: 'planet:sol:neptune',
  Pluto: 'dwarf:sol:pluto',
};

// --- stars ----------------------------------------------------------------------------------

export interface SkyStar {
  index: number;
  dir: Vec3; // unit vector, EQJ
  mag: number; // apparent magnitude from the Sun's position (≈ Earth's)
  color: [number, number, number];
}

/** The stars bright enough to draw on a sky chart (apparent magnitude ≤ limit). */
export function brightStars(data: StarData, limit = 6): SkyStar[] {
  const out: SkyStar[] = [];
  // stars.bin is sorted brightest first, so we can stop at the first one that's too faint.
  for (let i = 0; i < data.count; i++) {
    const mag = data.apparentMag[i]!;
    if (Number.isNaN(mag)) continue;
    if (mag > limit) break;
    const p: Vec3 = [
      data.positions[i * 3]!,
      data.positions[i * 3 + 1]!,
      data.positions[i * 3 + 2]!,
    ];
    const r = length(p);
    if (r === 0) continue; // the Sun itself
    out.push({
      index: i,
      dir: [p[0] / r, p[1] / r, p[2] / r],
      mag,
      color: [data.colors[i * 3]!, data.colors[i * 3 + 1]!, data.colors[i * 3 + 2]!],
    });
  }
  return out;
}

// --- from a place on Earth ------------------------------------------------------------------

export interface Horizontal {
  alt: number; // degrees above the horizon
  az: number; // degrees from north towards east
}

/** Rotation from EQJ to the observer's horizon at a time (precession and nutation included). */
export function horizonMatrix(
  time: Date,
  latDeg: number,
  lonDeg: number,
): Astronomy.RotationMatrix {
  return Astronomy.Rotation_EQJ_HOR(
    Astronomy.MakeTime(time),
    new Astronomy.Observer(latDeg, lonDeg, 0),
  );
}

export function toHorizontal(m: Astronomy.RotationMatrix, dir: Vec3): Horizontal {
  const v = Astronomy.RotateVector(
    m,
    new Astronomy.Vector(dir[0], dir[1], dir[2], Astronomy.MakeTime(0)),
  );
  // HOR axes: x north, y west, z zenith. Azimuth runs north → east, so east is −y.
  const alt = Math.asin(Math.max(-1, Math.min(1, v.z))) / RAD;
  const az = (Math.atan2(-v.y, v.x) / RAD + 360) % 360;
  return { alt, az };
}

export interface SkyBody extends Horizontal {
  body: string;
  mag: number | null;
  /** Moon only: illuminated fraction 0…1 and whether it's waxing. */
  phase?: { fraction: number; waxing: boolean };
}

/** Sun, Moon and planets seen from a place on Earth (with atmospheric refraction near the horizon). */
export function bodiesFromEarth(time: Date, latDeg: number, lonDeg: number): SkyBody[] {
  const t = Astronomy.MakeTime(time);
  const observer = new Astronomy.Observer(latDeg, lonDeg, 0);
  const bodies = [
    'Sun',
    'Moon',
    'Mercury',
    'Venus',
    'Mars',
    'Jupiter',
    'Saturn',
    'Uranus',
    'Neptune',
  ] as const;
  return bodies.map((body) => {
    const eq = Astronomy.Equator(body as Astronomy.Body, t, observer, true, true);
    const hor = Astronomy.Horizon(t, observer, eq.ra, eq.dec, 'normal');
    const result: SkyBody = { body, alt: hor.altitude, az: hor.azimuth, mag: null };
    if (body !== 'Sun') {
      const ill = Astronomy.Illumination(body as Astronomy.Body, t);
      result.mag = ill.mag;
      if (body === 'Moon') {
        result.phase = { fraction: ill.phase_fraction, waxing: Astronomy.MoonPhase(t) < 180 };
      }
    } else {
      result.mag = -26.7;
    }
    return result;
  });
}

/**
 * Stereographic projection of the sky dome, the way planispheres draw it: zenith at the centre,
 * the horizon on a circle of radius R; north up and EAST ON THE LEFT (you're looking up, so
 * east/west are mirrored compared with a map of the ground). Shapes near the horizon stay
 * recognisable, which is why star charts use this projection.
 */
export function projectDome(h: Horizontal, radius: number): { x: number; y: number } {
  const zenithDistance = (90 - h.alt) * RAD;
  const r = radius * Math.tan(zenithDistance / 2); // tan(45°) = 1 at the horizon
  const az = h.az * RAD;
  return { x: -r * Math.sin(az), y: -r * Math.cos(az) };
}

// --- from another planet --------------------------------------------------------------------

export interface PlanetSkyBody {
  body: string;
  /** Ecliptic longitude/latitude (degrees) of the body as seen from the observer planet. */
  lon: number;
  lat: number;
  distanceAu: number;
}

const ECL = Astronomy.Rotation_EQJ_ECL();

export function eclipticOf(dir: Vec3): { lon: number; lat: number } {
  const v = Astronomy.RotateVector(
    ECL,
    new Astronomy.Vector(dir[0], dir[1], dir[2], Astronomy.MakeTime(0)),
  );
  const r = Math.hypot(v.x, v.y, v.z);
  return { lon: (Math.atan2(v.y, v.x) / RAD + 360) % 360, lat: Math.asin(v.z / r) / RAD };
}

function helio(body: string, t: Astronomy.AstroTime): Vec3 {
  if (body === 'Sun') return [0, 0, 0];
  if (body === 'Moon') {
    const e = Astronomy.HelioVector(Astronomy.Body.Earth, t);
    const m = Astronomy.GeoMoon(t);
    return [e.x + m.x, e.y + m.y, e.z + m.z];
  }
  const v = Astronomy.HelioVector(body as Astronomy.Body, t);
  return [v.x, v.y, v.z];
}

/** Where the Sun, the planets (including Earth) and the Moon appear from `observer`. */
export function bodiesFromPlanet(observer: Planet, time: Date): PlanetSkyBody[] {
  const t = Astronomy.MakeTime(time);
  const here = helio(observer, t);
  return ['Sun', 'Moon', ...PLANETS]
    .filter((b) => b !== observer)
    .map((body) => {
      const p = helio(body, t);
      const d: Vec3 = [p[0] - here[0], p[1] - here[1], p[2] - here[2]];
      const dist = length(d);
      return { body, ...eclipticOf(d), distanceAu: dist };
    });
}

/**
 * The Sun seen from a distance of d AU: its apparent diameter scales as 1/d and its brightness as
 * 1/d² (inverse-square law), i.e. its magnitude changes by 5·log10(d). Exact, no model needed.
 */
export function sunFrom(distanceAu: number) {
  return {
    sizeRelativeToEarth: 1 / distanceAu,
    brightnessRelativeToEarth: 1 / distanceAu ** 2,
    magnitude: -26.74 + 5 * Math.log10(distanceAu),
  };
}
