/**
 * Which star is under the pointer?
 *
 * Three.js' built-in raycaster tests points against a sphere of fixed *world* size, but our stars
 * are drawn in *pixels* (bright ones bigger). So we do it the way the eye sees it: project every
 * visible star to the screen and take the nearest one within its drawn radius (plus a few pixels,
 * so small stars are still tappable on a phone). For 120,000 stars this is a few milliseconds,
 * and only runs on clicks (hover is throttled).
 */

import { apparentMagnitude, pointAlpha, pointSize } from './brightness';

export interface PickInput {
  /** Pointer position in CSS pixels relative to the canvas. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Column-major projection × view matrix (camera.projectionMatrix × camera.matrixWorldInverse). */
  projView: ArrayLike<number>;
  /** Camera position in world coordinates. */
  camera: [number, number, number];
  /** Floating origin: world = star position − offset (see StarMap). */
  offset: [number, number, number];
  positions: Float32Array;
  absoluteMag: Float32Array;
  limit: number;
  /** Extra tolerance in pixels (larger on touch screens). */
  slop: number;
}

export function pickStar(p: PickInput): number | null {
  const m = p.projView;
  let best: number | null = null;
  let bestScore = Infinity;
  const n = p.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const wx = p.positions[i * 3]! - p.offset[0];
    const wy = p.positions[i * 3 + 1]! - p.offset[1];
    const wz = p.positions[i * 3 + 2]! - p.offset[2];
    // Clip coordinates: projView × (wx, wy, wz, 1). w > 0 means in front of the camera.
    const w = m[3]! * wx + m[7]! * wy + m[11]! * wz + m[15]!;
    if (w <= 0) continue;
    const sx = ((m[0]! * wx + m[4]! * wy + m[8]! * wz + m[12]!) / w + 1) * 0.5 * p.width;
    const sy = (1 - (m[1]! * wx + m[5]! * wy + m[9]! * wz + m[13]!) / w) * 0.5 * p.height;
    const dx = sx - p.x;
    const dy = sy - p.y;
    const pixelDistSq = dx * dx + dy * dy;
    const reach = 24 + p.slop; // quick reject before the (slower) magnitude maths
    if (pixelDistSq > reach * reach) continue;

    const cx = wx - p.camera[0];
    const cy = wy - p.camera[1];
    const cz = wz - p.camera[2];
    const mag = apparentMagnitude(p.absoluteMag[i]!, Math.sqrt(cx * cx + cy * cy + cz * cz));
    if (Number.isNaN(mag) || pointAlpha(mag, p.limit) < 0.15) continue; // invisible: not pickable
    const radius = pointSize(mag, p.limit) / 2 + p.slop;
    const dist = Math.sqrt(pixelDistSq);
    if (dist > radius) continue;
    // Prefer the closer-to-pointer star; among similar ones, the brighter.
    const score = dist + mag * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
