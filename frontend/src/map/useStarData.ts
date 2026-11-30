/**
 * Loads the static map files (from public/data, i.e. the CDN in production — no API call):
 *   - stars.bin          positions, magnitudes, colours, flags   (~3 MB, needed to draw)
 *   - stars-labels.json  [index, name] for named stars            (~10 KB, needed to draw)
 *   - stars-ids.json     object id per star                       (~2 MB, only for clicks/search)
 */
import { useQuery } from '@tanstack/react-query';

import { starColors } from './color';
import { UNKNOWN_MAG } from './starShader';
import { type StarFile, parseStarFile } from './starfile';

export interface StarData extends StarFile {
  /** sRGB colour per star (3 floats each). */
  colors: Float32Array;
  /** Absolute magnitudes with NaN replaced by UNKNOWN_MAG (GPUs don't do NaN reliably). */
  absMagForGpu: Float32Array;
  labels: Map<number, string>;
}

const BASE = `${import.meta.env.BASE_URL}data/`;

async function loadStars(): Promise<StarData> {
  const [binary, labels] = await Promise.all([
    fetch(`${BASE}stars.bin`).then((r) => {
      if (!r.ok) throw new Error(`stars.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    fetch(`${BASE}stars-labels.json`).then((r) => r.json() as Promise<[number, string][]>),
  ]);
  const file = parseStarFile(binary);
  const absMagForGpu = Float32Array.from(file.absoluteMag, (m) =>
    Number.isNaN(m) ? UNKNOWN_MAG : m,
  );
  return { ...file, colors: starColors(file.colorBv), absMagForGpu, labels: new Map(labels) };
}

export function useStarData() {
  return useQuery({ queryKey: ['stars'], queryFn: loadStars, staleTime: Infinity, retry: 1 });
}

export interface StarIds {
  ids: string[];
  indexOf: Map<string, number>;
}

async function loadIds(): Promise<StarIds> {
  const ids = (await fetch(`${BASE}stars-ids.json`).then((r) => r.json())) as string[];
  return { ids, indexOf: new Map(ids.map((id, i) => [id, i])) };
}

/** Loaded right after the stars, in the background, so the first click is instant. */
export function useStarIds(enabled = true) {
  return useQuery({ queryKey: ['star-ids'], queryFn: loadIds, staleTime: Infinity, enabled });
}
