/**
 * Which page is shown, kept in the URL hash so pages can be linked and shared
 * (e.g. send someone "#/compare?ids=planet:sol:earth,star:hip:27989").
 *
 * Hash links work on any static host without server configuration, which is why there's no
 * router library: three pages don't need one.
 */
import { useEffect, useState } from 'react';

export type Route = { page: 'map' } | { page: 'compare'; ids: string[] } | { page: 'why-dark' };

export const MAX_COMPARE = 4;

export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?');
  if (path === '/why-dark') return { page: 'why-dark' };
  if (path === '/compare') {
    const ids = (new URLSearchParams(query).get('ids') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return { page: 'compare', ids: [...new Set(ids)].slice(0, MAX_COMPARE) };
  }
  return { page: 'map' };
}

export function routeToHash(route: Route): string {
  if (route.page === 'why-dark') return '#/why-dark';
  if (route.page === 'compare') return `#/compare?ids=${route.ids.join(',')}`;
  return '#/';
}

export function navigate(route: Route): void {
  window.location.hash = routeToHash(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}
