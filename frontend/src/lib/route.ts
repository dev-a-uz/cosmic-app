/**
 * Which page is shown, kept in the URL hash so pages can be linked and shared
 * (e.g. send someone "#/compare?ids=planet:sol:earth,star:hip:27989").
 *
 * Hash links work on any static host without server configuration, which is why there's no
 * router library: a handful of pages don't need one.
 */
import { useEffect, useState } from 'react';

export type Route =
  | { page: 'map' }
  | { page: 'compare'; ids: string[] }
  | { page: 'why-dark' }
  | { page: 'sky-above' }
  | { page: 'sky-from'; id: string }
  | { page: 'scale' };

export const MAX_COMPARE = 4;
/** Default star for "Sky from a star": from Proxima, our Sun is one of the brightest stars. */
export const DEFAULT_SKY_FROM = 'star:hip:70890';

export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  switch (path) {
    case '/why-dark':
      return { page: 'why-dark' };
    case '/sky-above':
      return { page: 'sky-above' };
    case '/scale':
      return { page: 'scale' };
    case '/sky-from':
      return { page: 'sky-from', id: params.get('id')?.trim() || DEFAULT_SKY_FROM };
    case '/compare': {
      const ids = (params.get('ids') ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return { page: 'compare', ids: [...new Set(ids)].slice(0, MAX_COMPARE) };
    }
    default:
      return { page: 'map' };
  }
}

export function routeToHash(route: Route): string {
  switch (route.page) {
    case 'why-dark':
      return '#/why-dark';
    case 'sky-above':
      return '#/sky-above';
    case 'scale':
      return '#/scale';
    case 'sky-from':
      return `#/sky-from?id=${route.id}`;
    case 'compare':
      return `#/compare?ids=${route.ids.join(',')}`;
    default:
      return '#/';
  }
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
