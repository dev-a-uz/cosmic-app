/**
 * Reads `stars.bin` (format: docs/star-file-format.md). Mirrors the Python writer/reader in
 * data-pipeline/pipeline/starfile.py.
 *
 * Every float array is a *view* onto the downloaded buffer (no copy), because each starts at a
 * multiple of 4 bytes. `positions` can go straight into a WebGL buffer.
 */

export const FLAG_EXOPLANET_HOST = 1 << 0;
export const FLAG_LOW_CONFIDENCE = 1 << 1;
export const FLAG_PROPER_NAME = 1 << 2;
export const FLAG_SUN = 1 << 3;

export interface StarFile {
  count: number;
  /** x, y, z per star, parsecs, heliocentric ICRS axes. */
  positions: Float32Array;
  apparentMag: Float32Array;
  absoluteMag: Float32Array;
  colorBv: Float32Array;
  flags: Uint8Array;
}

const MAGIC = 'CSTR';
const HEADER_BYTES = 16;

export function parseStarFile(buffer: ArrayBuffer): StarFile {
  const header = new DataView(buffer, 0, HEADER_BYTES);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== MAGIC) throw new Error('Not a Cosmic App star file');
  const version = header.getUint32(4, true); // true = little-endian
  if (version !== 1) throw new Error(`Unsupported star file version ${version}`);
  const count = header.getUint32(8, true);

  let offset = HEADER_BYTES;
  const take = (n: number) => {
    const view = new Float32Array(buffer, offset, n);
    offset += n * 4;
    return view;
  };
  const positions = take(count * 3);
  const apparentMag = take(count);
  const absoluteMag = take(count);
  const colorBv = take(count);
  const flags = new Uint8Array(buffer, offset, count);
  return { count, positions, apparentMag, absoluteMag, colorBv, flags };
}

/** Builds a file in the same format; used by tests and the end-to-end fixture. */
export function buildStarFile(
  stars: {
    xyz: [number, number, number];
    appMag: number;
    absMag: number;
    bv: number;
    flags?: number;
  }[],
): ArrayBuffer {
  const n = stars.length;
  const bytes = HEADER_BYTES + n * 24 + n + ((4 - (n % 4)) % 4);
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  [...MAGIC].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(4, 1, true);
  view.setUint32(8, n, true);
  const f = new Float32Array(buffer, HEADER_BYTES, n * 6);
  stars.forEach((s, i) => {
    f.set(s.xyz, i * 3);
    f[n * 3 + i] = s.appMag;
    f[n * 4 + i] = s.absMag;
    f[n * 5 + i] = s.bv;
  });
  new Uint8Array(buffer, HEADER_BYTES + n * 24, n).set(stars.map((s) => s.flags ?? 0));
  return buffer;
}
