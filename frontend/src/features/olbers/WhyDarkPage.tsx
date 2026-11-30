/**
 * "Why is the night sky dark?" (spec 6.2): the question this project started from.
 * Four short screens and an interactive sky; the physics is in simulation.ts.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OLBERS_INTRO } from '../../content/olbersIntro';
import { formatSignificant } from '../../i18n/format';
import { navigate } from '../../lib/route';
import { temperatureToRgb } from '../../map/color';
import { useLanguage } from '../navigation';
import { type Sky, type Universe, lineOfSight, makeSky, skyBrightness } from './simulation';

const GRID_W = 240;
const GRID_H = 120;

/** Slider position 0…100 ↔ 1…10,000 (billion years / light-years), logarithmic. */
const fromSlider = (v: number) => 10 ** (v / 25);
const toSlider = (x: number) => 25 * Math.log10(x);

function drawSky(canvas: HTMLCanvasElement, sky: Sky, u: Universe) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(sky.width, sky.height);
  // Colour cache: temperatures repeat, the blackbody integral doesn't need recomputing per pixel.
  const cache = new Map<number, [number, number, number]>();
  for (let i = 0; i < sky.hitDistance.length; i++) {
    const { brightness, temperature } = lineOfSight(sky.hitDistance[i]!, sky.temperature[i]!, u);
    let r = 0;
    let g = 0;
    let b = 0;
    if (brightness > 0) {
      const key = Math.round(Math.max(800, temperature) / 50) * 50;
      let color = cache.get(key);
      if (!color) cache.set(key, (color = temperatureToRgb(key)));
      // Below ~1000 K a blackbody is barely visible: fade it out rather than show bright red.
      const visible = brightness * Math.min(1, Math.max(0, (temperature - 800) / 1200));
      [r, g, b] = color.map((c) => c * visible * 255) as [number, number, number];
    }
    image.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
}

export function WhyDarkPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const sky = useMemo(() => makeSky(GRID_W, GRID_H), []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [forever, setForever] = useState(true); // infinite in size
  const [eternal, setEternal] = useState(true);
  const [size, setSize] = useState(toSlider(500));
  const [age, setAge] = useState(toSlider(13.8));
  const [expanding, setExpanding] = useState(false);

  const universe: Universe = {
    sizeGly: forever ? Infinity : fromSlider(size),
    ageGyr: eternal ? Infinity : fromSlider(age),
    expanding,
  };
  const brightness = skyBrightness(sky, universe);

  useEffect(() => {
    if (canvas.current) drawSky(canvas.current, sky, universe);
  });

  const intro = OLBERS_INTRO[lang];
  const pct = formatSignificant(brightness * 100, lang, brightness > 0.995 ? 3 : 2);

  return (
    <div className="absolute inset-x-0 top-0 bottom-14 z-20 overflow-y-auto bg-space-950 pt-16">
      <article className="mx-auto max-w-3xl px-5 pt-10 pb-16 text-slate-200">
        <p className="eyebrow text-sky-300">{t('olbers.eyebrow')}</p>
        <h2 className="headline-hero text-gradient mt-3 pb-1">{t('olbers.title')}</h2>

        {intro ? (
          <p className="mt-4 text-lg text-slate-100">{intro}</p>
        ) : (
          import.meta.env.DEV && (
            <p className="mt-4 rounded-xl border border-dashed border-slate-600 p-3 text-sm text-slate-400">
              Personal intro goes here: write it in src/content/olbersIntro.ts (shown only in
              development while empty).
            </p>
          )
        )}

        <section className="mt-20">
          <h3 className="headline-lg text-slate-50">{t('olbers.s1.title')}</h3>
          <p className="lead mt-4">{t('olbers.s1.p1')}</p>
          <p className="lead mt-4">{t('olbers.s1.p2')}</p>
        </section>

        <section className="mt-20" aria-labelledby="sim-title">
          <h3 id="sim-title" className="headline-lg text-slate-50">
            {t('olbers.sim.title')}
          </h3>
          <p className="mt-2 text-sm text-slate-300">{t('olbers.sim.help')}</p>
          <canvas
            ref={canvas}
            width={GRID_W}
            height={GRID_H}
            role="img"
            aria-label={t('olbers.sim.canvasLabel', { pct })}
            className="mt-4 aspect-[2/1] w-full rounded-2xl border border-slate-800 [image-rendering:pixelated]"
          />
          <p className="mt-2 text-center text-sm" aria-live="polite">
            {t('olbers.sim.brightness', { pct })}
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <fieldset className="rounded-xl border border-slate-800 p-3">
              <legend className="px-1 text-xs text-slate-400">{t('olbers.sim.sizeLegend')}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={forever}
                  onChange={(e) => setForever(e.target.checked)}
                  className="accent-sky-400"
                />
                {t('olbers.sim.infinite')}
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={size}
                disabled={forever}
                onChange={(e) => setSize(Number(e.target.value))}
                aria-label={t('olbers.sim.sizeLegend')}
                className="mt-2 w-full accent-sky-400 disabled:opacity-40"
              />
              <p className="text-xs text-slate-400">
                {forever
                  ? t('olbers.sim.noEdge')
                  : t('olbers.sim.sizeValue', {
                      value: formatSignificant(fromSlider(size), lang, 2),
                    })}
              </p>
            </fieldset>
            <fieldset className="rounded-xl border border-slate-800 p-3">
              <legend className="px-1 text-xs text-slate-400">{t('olbers.sim.ageLegend')}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={eternal}
                  onChange={(e) => setEternal(e.target.checked)}
                  className="accent-sky-400"
                />
                {t('olbers.sim.eternal')}
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={age}
                disabled={eternal}
                onChange={(e) => setAge(Number(e.target.value))}
                aria-label={t('olbers.sim.ageLegend')}
                className="mt-2 w-full accent-sky-400 disabled:opacity-40"
              />
              <p className="text-xs text-slate-400">
                {eternal
                  ? t('olbers.sim.noBeginning')
                  : t('olbers.sim.ageValue', {
                      value: formatSignificant(fromSlider(age), lang, 2),
                    })}
              </p>
            </fieldset>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={expanding}
              onChange={(e) => setExpanding(e.target.checked)}
              className="accent-sky-400"
            />
            {t('olbers.sim.expanding')}
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setForever(false);
                setEternal(false);
                setSize(toSlider(10000));
                setAge(toSlider(13.8));
                setExpanding(true);
              }}
              className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400"
            >
              {t('olbers.sim.ourUniverse')}
            </button>
            <button
              type="button"
              onClick={() => {
                setForever(true);
                setEternal(true);
                setExpanding(false);
              }}
              className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              {t('olbers.sim.paradox')}
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-400">{t('olbers.sim.toyNote')}</p>
        </section>

        <section className="mt-20">
          <h3 className="headline-lg text-slate-50">{t('olbers.s2.title')}</h3>
          <p className="lead mt-4">{t('olbers.s2.p1')}</p>
        </section>

        <section className="mt-20">
          <h3 className="headline-lg text-slate-50">{t('olbers.s3.title')}</h3>
          <p className="lead mt-4">{t('olbers.s3.p1')}</p>
        </section>

        <section className="mt-24 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-transparent p-8 sm:p-10">
          <h3 className="headline-xl text-gradient pb-1">{t('olbers.answer.title')}</h3>
          <p className="lead mt-4">{t('olbers.answer.p1')}</p>
        </section>

        <button
          type="button"
          onClick={() => navigate({ page: 'map' })}
          className="mt-8 rounded-full border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
        >
          ← {t('compare.backToMap')}
        </button>
      </article>
    </div>
  );
}
