/** TanStack Query hooks: caching, retries and loading states for every API call. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { getCompare, getDistance, getObject, searchObjects } from './api';

/** Objects never change while the app runs (the data is rebuilt offline). */
const FOREVER = Infinity;

export function useObject(id: string | null) {
  return useQuery({
    queryKey: ['object', id],
    queryFn: ({ signal }) => getObject(id!, signal),
    enabled: id !== null,
    staleTime: FOREVER,
  });
}

export function useSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) => searchObjects(q, signal),
    enabled: q.length > 0,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData, // keep old results visible while typing
  });
}

export function useDistance(a: string | null, b: string | null) {
  return useQuery({
    queryKey: ['distance', a, b],
    queryFn: ({ signal }) => getDistance(a!, b!, signal),
    enabled: a !== null && b !== null && a !== b,
    staleTime: 60 * 60_000,
    retry: (count, error) =>
      count < 1 && !('status' in error && (error as { status: number }).status === 422),
  });
}

/** Distance shown in an object's panel: stars from the Sun, Solar System bodies from Earth (today). */
export function referenceFor(id: string, kind: string): string | null {
  if (id === 'star:sol') return null;
  if (id === 'planet:sol:earth') return 'star:sol';
  return ['planet', 'dwarf_planet', 'moon'].includes(kind) ? 'planet:sol:earth' : 'star:sol';
}

export function useCompare(ids: string[]) {
  return useQuery({
    queryKey: ['compare', ...ids],
    queryFn: ({ signal }) => getCompare(ids, signal),
    enabled: ids.length >= 2,
    staleTime: FOREVER,
  });
}
