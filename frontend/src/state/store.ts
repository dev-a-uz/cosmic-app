/**
 * App-wide UI state (Zustand). Kept small: what is selected, what the camera should fly to, the
 * distance tool, and the map layers. Server data lives in TanStack Query, not here.
 */
import { create } from 'zustand';

/** A request for the map to fly somewhere. `nonce` makes repeating the same request work. */
export type FlyRequest =
  | { kind: 'star'; index: number; nonce: number }
  | { kind: 'fit'; indices: [number, number]; nonce: number }
  | { kind: 'home'; nonce: number };

export interface DistanceTool {
  a: string | null;
  b: string | null;
  /** True while waiting for the user to choose B (by search or by tapping a star). */
  choosingB: boolean;
}

export interface Layers {
  names: boolean;
  exoplanetHosts: boolean;
  milkyWay: boolean;
  grid: boolean;
}

interface State {
  selectedId: string | null;
  fly: FlyRequest | null;
  distance: DistanceTool;
  layers: Layers;
  /** Objects picked for the comparison view (2–4 are compared). */
  compareIds: string[];
  /** "Sky from a star": the star the camera stands on (null = normal map). */
  observerId: string | null;
  /** Brightness slider: extra magnitudes of "exposure" (0 = realistic, up to 4 = show faint stars). */
  boost: number;
  /** Has the user touched the map yet? (Stops the first-load slow orbit and hides the prompt.) */
  interacted: boolean;

  select: (id: string | null) => void;
  flyToStar: (index: number) => void;
  flyToFit: (a: number, b: number) => void;
  flyHome: () => void;
  startDistance: (fromId: string) => void;
  setDistanceB: (id: string) => void;
  clearDistance: () => void;
  toggleLayer: (layer: keyof Layers) => void;
  markInteracted: () => void;
  toggleCompare: (id: string) => void;
  clearCompare: () => void;
  setObserver: (id: string | null) => void;
  setBoost: (boost: number) => void;
}

let nonce = 0;

export const useAppStore = create<State>((set) => ({
  selectedId: null,
  fly: null,
  distance: { a: null, b: null, choosingB: false },
  layers: { names: true, exoplanetHosts: false, milkyWay: true, grid: false },
  compareIds: [],
  observerId: null,
  boost: 0,
  interacted: false,

  select: (id) => set({ selectedId: id }),
  flyToStar: (index) => set({ fly: { kind: 'star', index, nonce: ++nonce }, interacted: true }),
  flyToFit: (a, b) =>
    set({ fly: { kind: 'fit', indices: [a, b], nonce: ++nonce }, interacted: true }),
  flyHome: () => set({ fly: { kind: 'home', nonce: ++nonce } }),
  startDistance: (fromId) => set({ distance: { a: fromId, b: null, choosingB: true } }),
  setDistanceB: (id) => set((s) => ({ distance: { ...s.distance, b: id, choosingB: false } })),
  clearDistance: () => set({ distance: { a: null, b: null, choosingB: false } }),
  toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  markInteracted: () => set({ interacted: true }),
  toggleCompare: (id) =>
    set((s) => ({
      compareIds: s.compareIds.includes(id)
        ? s.compareIds.filter((x) => x !== id)
        : [...s.compareIds, id].slice(-4), // at most 4: the oldest drops out
    })),
  clearCompare: () => set({ compareIds: [] }),
  setObserver: (id) => set(id ? { observerId: id, interacted: true } : { observerId: null }),
  setBoost: (boost) => set({ boost }),
}));
