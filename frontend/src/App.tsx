import { Suspense, lazy, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { HealthBadge } from './components/HealthBadge';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { CompareTray } from './features/compare/CompareTray';
import { MapControls } from './features/MapControls';
import { SearchBar } from './features/SearchBar';
import { SidePanel } from './features/SidePanel';
import { DEFAULT_SKY_FROM, type Route, navigate, useRoute } from './lib/route';
import { SkyFromBanner } from './features/SkyFromBanner';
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
const SkyPage = lazy(() => import('./features/sky/SkyPage').then((m) => ({ default: m.SkyPage })));
const ScalePage = lazy(() =>
  import('./features/scale/ScalePage').then((m) => ({ default: m.ScalePage })),
);

/** Bottom-bar modes and the page each opens. "Sky from a star" starts from the selected star
 *  (or Proxima Centauri, from where our Sun is one of the brightest stars). */
const MODES: { key: string; route: () => Route }[] = [
  { key: 'map', route: () => ({ page: 'map' }) },
  { key: 'skyAboveYou', route: () => ({ page: 'sky-above' }) },
  {
    key: 'skyFromStar',
    route: () => {
      const selected = useAppStore.getState().selectedId;
      return { page: 'sky-from', id: selected?.startsWith('star:') ? selected : DEFAULT_SKY_FROM };
    },
  },
  { key: 'scale', route: () => ({ page: 'scale' }) },
  { key: 'whyDark', route: () => ({ page: 'why-dark' }) },
];
const PAGE_OF_MODE: Record<string, Route['page']> = {
  map: 'map',
  skyAboveYou: 'sky-above',
  skyFromStar: 'sky-from',
  scale: 'scale',
  whyDark: 'why-dark',
};

export default function App() {
  const { t } = useTranslation();
  const interacted = useAppStore((s) => s.interacted);
  const route = useRoute();
  const onMap = route.page === 'map';
  const routeId = route.page === 'sky-from' ? route.id : null;

  // "Sky from a star" lives on the map itself: tell the map which star to stand on.
  useEffect(() => {
    useAppStore.getState().setObserver(routeId);
  }, [routeId]);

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
        {route.page === 'sky-above' && <SkyPage />}
        {route.page === 'scale' && <ScalePage />}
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

      {(onMap || route.page === 'sky-from') && <MapControls />}

      {onMap && !interacted && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 z-10 flex flex-col items-center px-6 text-center">
          <p className="eyebrow text-sky-300">{t('home.eyebrow')}</p>
          <h2 className="headline-hero mt-3 max-w-4xl text-slate-50 drop-shadow-[0_2px_24px_rgba(5,7,15,0.9)]">
            {t('home.heroLine1')}
            <br />
            <span className="text-gradient">{t('home.heroLine2')}</span>
          </h2>
          <a
            href="#/why-dark"
            className="pointer-events-auto mt-6 rounded-full bg-white/10 px-5 py-2.5 text-[15px] font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
          >
            {t('home.whyDarkLink')}
          </a>
        </div>
      )}

      {route.page === 'sky-from' && <SkyFromBanner id={route.id} />}
      {onMap && <SidePanel />}
      {onMap && <CompareTray />}

      <footer className="absolute inset-x-0 bottom-0 z-30 flex h-14 items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/85 px-3 backdrop-blur">
        <nav aria-label={t('modes.label')} className="flex gap-1.5 overflow-x-auto">
          {MODES.map(({ key, route: target }) => {
            const current = PAGE_OF_MODE[key] === route.page;
            return (
              <button
                key={key}
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => navigate(target())}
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
