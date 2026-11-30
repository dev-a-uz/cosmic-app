/**
 * One search box (spec 6.1): fuzzy, typo-tolerant, keyboard friendly.
 * `/` focuses it, ↑/↓ move through results, Enter chooses, Escape closes.
 * Built as an ARIA combobox so screen readers announce the results list.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type SearchHit } from '../lib/api';
import { useNameOf } from '../lib/localNames';
import { useSearch } from '../lib/queries';
import { navigate } from '../lib/route';
import { KIND_ICON } from './icons';
import { useChooseObject } from './navigation';

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export function SearchBar() {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // Closing is delayed after blur so a click on a result still lands. If focus comes back first
  // (tap out and straight back in), that pending close must be cancelled.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listId = useId();
  const query = useDebounced(text, 180);
  const search = useSearch(query);
  const choose = useChooseObject();
  const hits = search.data ?? [];

  // "/" anywhere (except while typing in a field) focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.key !== '/' ||
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      )
        return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => setActive(0), [search.data]);

  const pick = (hit: SearchHit) => {
    // On "Sky from a star", picking another star moves you to it; elsewhere, go back to the map.
    if (window.location.hash.startsWith('#/sky-from') && hit.kind === 'star') {
      navigate({ page: 'sky-from', id: hit.id });
      setOpen(false);
      setText('');
      input.current?.blur();
      return;
    }
    if (window.location.hash && !['', '#', '#/'].includes(window.location.hash))
      navigate({ page: 'map' });
    choose(hit.id);
    setOpen(false);
    setText('');
    input.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && hits[active]) {
      e.preventDefault();
      pick(hits[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  };

  const showList = open && text.trim().length > 0;
  const status = search.isError
    ? t('search.error')
    : search.isFetching && hits.length === 0
      ? t('search.loading')
      : search.isSuccess && hits.length === 0 && query === text
        ? t('search.none', { query: text.trim() })
        : null;

  return (
    <div className="relative w-full max-w-md">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={t('search.label')}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
        placeholder={t('search.placeholder')}
        title={t('search.shortcut')}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          clearTimeout(closeTimer.current);
          setOpen(true);
        }}
        onBlur={() => {
          closeTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={onKeyDown}
        className="w-full rounded-full border border-slate-700 bg-slate-900/85 px-4 py-2.5 text-sm text-slate-100 shadow-lg backdrop-blur placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
      />
      {showList && (
        <div className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/95 shadow-xl backdrop-blur">
          {status && (
            <p role="status" className="px-4 py-3 text-sm text-slate-300">
              {status}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label={t('search.label')}>
            {hits.map((hit, i) => (
              <li
                key={hit.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()} // keep focus so the click registers
                onClick={() => pick(hit)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm ${i === active ? 'bg-slate-800' : ''}`}
              >
                <span aria-hidden="true" className="w-4 text-center text-sky-300">
                  {KIND_ICON[hit.kind]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-slate-100">{nameOf(hit.id, hit.name)}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {t(`kind.${hit.kind}`)}
                    {hit.matched_alias !== nameOf(hit.id, hit.name) &&
                      ` · ${t('search.alias', { alias: hit.matched_alias })}`}
                    {hit.via === 'simbad' && ` · ${t('search.viaSimbad')}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
