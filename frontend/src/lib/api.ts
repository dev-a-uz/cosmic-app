/**
 * The one place that knows where the backend lives.
 *
 * Development: empty VITE_API_BASE_URL → "/api", which Vite proxies to localhost:8000.
 * Production: VITE_API_BASE_URL is the deployed backend's URL (set in Vercel).
 *
 * Types come from the backend's OpenAPI schema (`make api-types` regenerates api-types.ts), so a
 * change in the API shows up here as a type error instead of a runtime surprise.
 */
import type { components } from './api-types';

type Schemas = components['schemas'];
export type Health = Schemas['Health'];
export type CelestialObject = Schemas['CelestialObject'];
export type SearchHit = Schemas['SearchHit'];
export type DistanceResponse = Schemas['DistanceResponse'];
export type CompareResponse = Schemas['CompareResponse'];
export type SolarSystemResponse = Schemas['SolarSystemResponse'];
export type Kind = CelestialObject['kind'];

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

/** An error the UI can explain: `status` 0 means the server couldn't be reached at all. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Server unreachable');
  }
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      detail = ((await response.json()) as { detail?: string }).detail ?? detail;
    } catch {
      // not JSON: keep the status text
    }
    throw new ApiError(response.status, detail);
  }
  return (await response.json()) as T;
}

export const getHealth = (signal?: AbortSignal) => getJson<Health>('/health', signal);

export const searchObjects = (q: string, signal?: AbortSignal) =>
  getJson<SearchHit[]>(`/search?${new URLSearchParams({ q, limit: '8' })}`, signal);

export const getObject = (id: string, signal?: AbortSignal) =>
  getJson<CelestialObject>(`/objects/${encodeURIComponent(id).replace(/%3A/g, ':')}`, signal);

export const getDistance = (a: string, b: string, signal?: AbortSignal) =>
  getJson<DistanceResponse>(`/distance?${new URLSearchParams({ a, b })}`, signal);

export const getCompare = (ids: string[], signal?: AbortSignal) =>
  getJson<CompareResponse>(`/compare?${new URLSearchParams({ ids: ids.join(',') })}`, signal);
