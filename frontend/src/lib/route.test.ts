import { describe, expect, it } from 'vitest';

import { parseHash, routeToHash } from './route';

describe('routes', () => {
  it('defaults to the map', () => {
    expect(parseHash('')).toEqual({ page: 'map' });
    expect(parseHash('#/')).toEqual({ page: 'map' });
    expect(parseHash('#/nonsense')).toEqual({ page: 'map' });
  });

  it('parses the Olbers page', () => {
    expect(parseHash('#/why-dark')).toEqual({ page: 'why-dark' });
  });

  it('parses comparison ids: trimmed, deduplicated, at most four', () => {
    expect(parseHash('#/compare?ids=a, b,a,c,d,e')).toEqual({
      page: 'compare',
      ids: ['a', 'b', 'c', 'd'],
    });
    expect(parseHash('#/compare')).toEqual({ page: 'compare', ids: [] });
  });

  it('round-trips ids with colons', () => {
    const route = { page: 'compare' as const, ids: ['planet:sol:earth', 'star:hip:27989'] };
    expect(parseHash(routeToHash(route))).toEqual(route);
  });
});

describe('mode routes', () => {
  it('parses the three sky modes', () => {
    expect(parseHash('#/sky-above')).toEqual({ page: 'sky-above' });
    expect(parseHash('#/scale')).toEqual({ page: 'scale' });
    expect(parseHash('#/sky-from?id=star:hip:27989')).toEqual({
      page: 'sky-from',
      id: 'star:hip:27989',
    });
  });

  it('sky-from defaults to Proxima Centauri', () => {
    expect(parseHash('#/sky-from')).toEqual({ page: 'sky-from', id: 'star:hip:70890' });
  });

  it('round-trips every route', () => {
    for (const hash of [
      '#/',
      '#/why-dark',
      '#/sky-above',
      '#/scale',
      '#/sky-from?id=star:hip:24436',
    ]) {
      expect(routeToHash(parseHash(hash))).toBe(hash);
    }
  });
});
