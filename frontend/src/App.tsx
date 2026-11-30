import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';

import { HealthBadge } from './components/HealthBadge';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { CompareTray } from './features/compare/CompareTray';
import { MapControls } from './features/MapControls';
import { SearchBar } from './features/SearchBar';
import { SidePanel } from './features/SidePanel';
import { type Route, navigate, useRoute } from './lib/route';
import { useAppStore } from './state/store';

// three.js and the map code are only downloaded when the map is first shown, so the page itself
// (search, text, layout) appears immediately and the initial bundle stays small (spec 11).
// The other pages are split off the same way.
const StarMap = lazy(() => import('./map/StarMap'));
const CompareView = lazy(() =>
  import('./features/compare/CompareView').then((m) => ({ default: m.CompareView })),
);
const WhyDarkPage = lazy(() =>
  import('./features/olbers/WhyDarkPage').then((m) => ({ default: m.WhyDarkPage })),
);

/** Bottom-bar modes and the page each opens (null = not built yet). */
const MODES: { key: string; route: Route | null }[] = [
  { key: 'map', route: { page: 'map' } },
  { key: 'skyAboveYou', route: null },
  { key: 'skyFromStar', route: null },
  { key: 'scale', route: null },
  { key: 'whyDark', route: { page: 'why-dark' } },
];

export default function App() {
  const { t } = useTranslation();
  const interacted = useAppStore((s) => s.interacted);
  const route = useRoute();
  const onMap = route.page === 'map';

  return (
    <div className="relative h-dvh overflow-hidden">
      <Suspense
        fallback={
          <p className="absolute inset-0 grid place-items-center text-sm text-slate-300">
            {t('map.loading')}
          </p>
        }
      >
        <StarMap />
        {route.page === 'compare' && <CompareView ids={route.ids} />}
        {route.page === 'why-dark' && <WhyDarkPage />}
      </Suspense>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-3 p-3">
        <h1 className="pointer-events-auto hidden shrink-0 text-base font-semibold tracking-wide sm:block">
          <a href="#/">{t('app.name')}</a>
        </h1>
        <div className="pointer-events-auto flex flex-1 justify-center">
          <SearchBar />
        </div>
        <div className="pointer-events-auto shrink-0">
          <LanguageSwitcher />
        </div>
      </header>

      {onMap && (
        <div className="max-md:hidden">
          <MapControls />
        </div>
      )}

      {onMap && !interacted && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 z-10 flex flex-col items-center gap-2 px-6 text-center">
          <p className="text-lg font-light text-slate-100 drop-shadow sm:text-2xl">
            {t('home.prompt')}
          </p>
          <a
            href="#/why-dark"
            className="pointer-events-auto text-sm text-sky-300 underline-offset-4 hover:underline"
          >
            {t('home.whyDarkLink')}
          </a>
        </div>
      )}

      {onMap && <SidePanel />}
      {onMap && <CompareTray />}

      <footer className="absolute inset-x-0 bottom-0 z-30 flex h-14 items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/85 px-3 backdrop-blur">
        <nav aria-label={t('modes.label')} className="flex gap-1.5 overflow-x-auto">
          {MODES.map(({ key, route: target }) => {
            const current = target?.page === route.page;
            return (
              <button
                key={key}
                type="button"
                disabled={target === null}
                aria-current={current ? 'page' : undefined}
                title={target === null ? t('modes.comingSoon') : undefined}
                onClick={() => target && navigate(target)}
                className="shrink-0 rounded-full border border-slate-700 px-3 py-1.5 text-xs whitespace-nowrap text-slate-300 hover:enabled:bg-slate-800 aria-[current=page]:border-sky-400 aria-[current=page]:text-sky-200 disabled:opacity-60"
              >
                {t(`modes.${key}`)}
              </button>
            );
          })}
        </nav>
        <div className="hidden shrink-0 sm:block">
          <HealthBadge />
        </div>
      </footer>
    </div>
  );
}
