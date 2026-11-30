/** Small vector helpers shared by the map and the sky views (no three.js needed). */

export type Vec3 = [number, number, number];

const RAD = Math.PI / 180;

/** Unit vector for RA/Dec (degrees), ICRS axes: x → RA 0h, y → RA 6h, z → north pole. */
export function spherical(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * RAD;
  const dec = decDeg * RAD;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

/** RA (0–360°) and Dec (−90…90°) of a direction vector (need not be unit length). */
export function toRaDec([x, y, z]: Vec3): { ra: number; dec: number } {
  const r = Math.hypot(x, y, z);
  const ra = (Math.atan2(y, x) / RAD + 360) % 360;
  return { ra, dec: Math.asin(z / r) / RAD };
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function length(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
