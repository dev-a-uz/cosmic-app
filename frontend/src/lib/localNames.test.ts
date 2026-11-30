import { describe, expect, it } from 'vitest';

import { indexLocalNames, pickName } from './localNames';

const names = indexLocalNames([
  { id: 'star:hip:27989', ru: 'Бетельгейзе', uz: 'Betelgeyze', index: 9 },
  { id: 'moon:earth:moon', ru: 'Луна', uz: 'Oy' },
]);

describe('names in the reader’s language', () => {
  it('uses the translation for Russian and Uzbek', () => {
    const t = names.byId.get('star:hip:27989');
    expect(pickName(t, 'ru', 'Betelgeuse')).toBe('Бетельгейзе');
    expect(pickName(t, 'uz', 'Betelgeuse')).toBe('Betelgeyze');
  });

  it('keeps the official name in English', () => {
    expect(pickName(names.byId.get('star:hip:27989'), 'en', 'Betelgeuse')).toBe('Betelgeuse');
  });

  it('keeps the official name when there is no reviewed translation', () => {
    expect(pickName(names.byId.get('star:hip:24436'), 'ru', 'Rigel A')).toBe('Rigel A');
    expect(pickName({ ru: 'Луна' }, 'uz', 'Moon')).toBe('Moon'); // no Uzbek in this row
  });

  it('finds map stars by their stars.bin index; planets have none', () => {
    expect(names.byIndex.get(9)?.ru).toBe('Бетельгейзе');
    expect([...names.byIndex.keys()]).toEqual([9]);
  });
});
