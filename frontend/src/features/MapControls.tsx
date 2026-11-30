/**
 * Map controls (spec 6.1, "toggle layers", plus more ways to explore): layers, a brightness
 * slider, a guided tour of famous stars, and "back to the Sun". On phones it folds into a button.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion';
import { useStarIds } from '../map/useStarData';
import { type Layers, useAppStore } from '../state/store';

/** Tour stops: the Sun's neighbourhood outwards. Each one is visited for TOUR_STOP_MS. */
const TOUR = [
  'star:hip:70890', // Proxima Centauri, the nearest star
  'star:hip:71683', // Rigil Kentaurus (α Cen A)
  'star:hip:32349', // Sirius, the brightest star in our night sky
  'star:hip:91262', // Vega
  'star:hip:27989', // Betelgeuse, a red supergiant
  'star:hip:24436', // Rigel, a blue supergiant
  'star:hip:11767', // Polaris
];
const TOUR_STOP_MS = 7000;

export function MapControls() {
  const { t } = useTranslation();
  const layers = useAppStore((s) => s.layers);
  const boost = useAppStore((s) => s.boost);
  const { toggleLayer, flyHome, select, setBoost } = useAppStore.getState();
  const ids = useStarIds();
  const reducedMotion = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const [touring, setTouring] = useState(false);
  const step = useRef(0);

  // The tour: fly to each stop in turn, opening its details. Any interaction with the map
  // (interacted flag set again by a drag) doesn't stop it; the Stop button does.
  useEffect(() => {
    if (!touring || !ids.data) return;
    const visit = () => {
      const id = TOUR[step.current % TOUR.length]!;
      const index = ids.data!.indexOf.get(id);
      if (index !== undefined) {
        const store = useAppStore.getState();
        store.select(id);
        store.flyToStar(index);
      }
      step.current += 1;
      if (step.current >= TOUR.length) setTimeout(() => setTouring(false), TOUR_STOP_MS);
    };
    visit();
    const timer = setInterval(visit, reducedMotion ? TOUR_STOP_MS * 1.5 : TOUR_STOP_MS);
    return () => clearInterval(timer);
  }, [touring, ids.data, reducedMotion]);

  const toggle = (key: keyof Layers, label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-[13px] text-slate-200">
      <input
        type="checkbox"
        checked={layers[key]}
        onChange={() => toggleLayer(key)}
        className="accent-sky-400"
      />
      {label}
    </label>
  );

  const panel = (
    <div className="flex w-56 flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/80 p-4 backdrop-blur-xl">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="eyebrow mb-1.5 text-[11px] text-slate-400">{t('map.layers')}</legend>
        {toggle('names', t('map.names'))}
        {toggle('exoplanetHosts', t('map.exoplanetHosts'))}
        {toggle('milkyWay', t('map.milkyWay'))}
        {toggle('grid', t('map.grid'))}
      </fieldset>
      <label className="flex flex-col gap-1 text-[13px] text-slate-200">
        {t('map.brightness')}
        <input
          type="range"
          min={0}
          max={4}
          step={0.5}
          value={boost}
          onChange={(e) => setBoost(Number(e.target.value))}
          className="accent-sky-400"
        />
        <span className="text-[11px] text-slate-400">
          {boost === 0 ? t('map.brightnessReal') : t('map.brightnessBoosted')}
        </span>
      </label>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            step.current = 0;
            setTouring((v) => !v);
          }}
          disabled={!ids.data}
          className="rounded-full bg-sky-500 px-3 py-1.5 text-[13px] font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {touring ? t('map.tourStop') : `✦ ${t('map.tour')}`}
        </button>
        <button
          type="button"
          onClick={() => {
            setTouring(false);
            select(null);
            flyHome();
          }}
          className="rounded-full border border-white/15 px-3 py-1.5 text-[13px] text-slate-200 hover:bg-white/10"
        >
          ☉ {t('map.home')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="pointer-events-auto absolute top-20 left-3 z-20">
      <div className="hidden md:block">{panel}</div>
      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="rounded-full border border-white/15 bg-slate-950/80 px-3 py-1.5 text-[13px] text-slate-100 backdrop-blur"
        >
          {open ? '×' : '☰'} {t('map.layers')}
        </button>
        {open && <div className="mt-2">{panel}</div>}
      </div>
    </div>
  );
}
