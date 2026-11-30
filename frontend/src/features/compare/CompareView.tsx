/**
 * Comparison of 2–4 objects (spec 6.1): a table in common units, a to-scale size picture and a
 * temperature bar. Reached at #/compare?ids=a,b,c, so a comparison can be shared as a link.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatSignificant } from '../../i18n/format';
import type { CompareResponse } from '../../lib/api';
import { useNameOf } from '../../lib/localNames';
import { useCompare } from '../../lib/queries';
import { navigate } from '../../lib/route';
import { temperatureToRgb } from '../../map/color';
import { KIND_ICON } from '../icons';
import { useLanguage } from '../navigation';
import { Unknown } from '../Value';
import { T_AXIS_MAX, T_AXIS_MIN, layoutCircles, temperaturePosition } from './scale';

type Item = CompareResponse['items'][number];

const LY_PER_PC = 3.2615637771674333; // derived in backend/app/astro/distance.py
const SOLAR_SYSTEM = /^(star:sol|planet:sol:|dwarf:sol:|moon:earth:)/;

function rgb(kelvin: number | null | undefined): string {
  if (kelvin == null || kelvin < 1500) return 'rgb(148 163 184)'; // planets / unknown: neutral
  const [r, g, b] = temperatureToRgb(kelvin);
  return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;
}

function sourceOf(item: Item, field: string): string | undefined {
  return item.object.sources.find((s) => s.field === field)?.source;
}

export function CompareView({ ids }: { ids: string[] }) {
  const { t } = useTranslation();
  const compare = useCompare(ids);
  const nameOf = useNameOf();
  // Names in the interface language, once here, so every table cell and picture label uses them.
  const items = compare.data?.items.map((i) => ({
    ...i,
    object: { ...i.object, name: nameOf(i.object.id, i.object.name) },
  }));

  return (
    <div className="absolute inset-x-0 top-0 bottom-14 z-20 overflow-y-auto bg-space-950 pt-16">
      <div className="mx-auto max-w-5xl px-5 pt-10 pb-16">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="headline-xl text-slate-50">{t('compare.title')}</h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'map' })}
            className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            ← {t('compare.backToMap')}
          </button>
        </div>
        {ids.length < 2 && <p className="text-slate-300">{t('compare.needTwo')}</p>}
        {ids.length >= 2 && compare.isPending && (
          <p className="text-slate-300">{t('panel.loading')}</p>
        )}
        {compare.isError && <p className="text-rose-300">{t('compare.error')}</p>}
        {items && <Comparison items={items} />}
      </div>
    </div>
  );
}

function Comparison({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const fmt = (v: number | null | undefined, digits = 3) =>
    v == null ? <Unknown /> : formatSignificant(v, lang, digits);

  const rows: { label: string; field: string; cell: (i: Item) => React.ReactNode }[] = [
    { label: t('compare.kind'), field: 'kind', cell: (i) => t(`kind.${i.object.kind}`) },
    {
      label: t('compare.distance'),
      field: 'distance',
      cell: (i) =>
        // Solar System bodies (and the Sun itself) move daily; their distance isn't a single number.
        SOLAR_SYSTEM.test(i.object.id) ? (
          t('compare.inSolarSystem')
        ) : i.object.distance_pc == null ? (
          <Unknown />
        ) : (
          <>
            {fmt(i.object.distance_pc * LY_PER_PC)} {t('units.ly')}
          </>
        ),
    },
    {
      label: t('panel.fields.radius'),
      field: 'radius',
      cell: (i) =>
        i.radius_km == null ? (
          <Unknown />
        ) : (
          <>
            {fmt(i.radius_earth)} {t('units.earth_radius')}
            <span className="block text-xs text-slate-400">
              {fmt(i.radius_solar)} {t('units.solar_radius')} · {fmt(i.radius_km)} {t('units.km')}
            </span>
          </>
        ),
    },
    {
      label: t('panel.fields.mass'),
      field: 'mass',
      cell: (i) =>
        i.mass_kg == null ? (
          <Unknown />
        ) : (
          <>
            {fmt(i.mass_earth)} {t('units.earth_mass')}
            <span className="block text-xs text-slate-400">
              {fmt(i.mass_solar)} {t('units.solar_mass')}
            </span>
            {i.object.mass?.kind === 'minimum_mass' && (
              <span className="block text-xs text-slate-400">{t('panel.minimumMass')}</span>
            )}
            {i.object.mass?.kind === 'calculated_mass' && (
              <span className="block text-xs text-amber-200">{t('panel.calculated')}</span>
            )}
          </>
        ),
    },
    {
      label: t('panel.fields.temperature'),
      field: 'temperature_k',
      cell: (i) =>
        i.temperature_k == null ? (
          <Unknown />
        ) : (
          <>
            {fmt(i.temperature_k, 4)} {t('units.kelvin')}
          </>
        ),
    },
  ];

  return (
    <>
      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-left">
              <th scope="col" className="p-3 text-xs font-normal text-slate-400" />
              {items.map((i) => (
                <th key={i.object.id} scope="col" className="p-3 font-semibold text-slate-50">
                  <span aria-hidden="true" className="mr-1 text-sky-300">
                    {KIND_ICON[i.object.kind]}
                  </span>
                  {i.object.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-slate-800 last:border-0">
                <th scope="row" className="p-3 text-left text-xs font-normal text-slate-400">
                  {row.label}
                </th>
                {items.map((i) => (
                  <td key={i.object.id} className="p-3 align-top text-slate-100">
                    {row.cell(i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SizePicture items={items} />
      <TemperatureBar items={items} />

      <details className="mt-6 text-xs text-slate-400">
        <summary className="cursor-pointer text-slate-300">{t('panel.sources')}</summary>
        <ul className="mt-2 space-y-1">
          {items.flatMap((i) =>
            ['distance', 'radius', 'mass', 'temperature_k']
              .map((f) => [f, sourceOf(i, f)] as const)
              .filter(([, s]) => s)
              .map(([f, s]) => (
                <li key={`${i.object.id}-${f}`}>
                  <span className="text-slate-300">{i.object.name}</span> · {f}: {s}
                </li>
              )),
          )}
        </ul>
      </details>
    </>
  );
}

const W = 1000;
const H = 320;

function SizePicture({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const sized = useMemo(
    () =>
      items
        .filter((i) => i.radius_km != null)
        .map((i) => ({ id: i.object.id, radiusKm: i.radius_km! })),
    [items],
  );
  const largest = [...sized].sort((a, b) => b.radiusKm - a.radiusKm)[0]?.id ?? '';
  const [fit, setFit] = useState(largest);
  const fitId = sized.some((s) => s.id === fit) ? fit : largest;
  const { circles } = layoutCircles(sized, fitId, W, H);
  const byId = new Map(items.map((i) => [i.object.id, i]));
  const missing = items.filter((i) => i.radius_km == null);

  if (sized.length === 0) return null;
  return (
    <section aria-labelledby="sizes-title" className="mt-16">
      <h3 id="sizes-title" className="headline-lg text-slate-50">
        {t('compare.sizesTitle')}
      </h3>
      <p className="mt-1 text-xs text-slate-400">{t('compare.sizesHelp')}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('compare.fitLabel')}>
        {sized.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === fitId}
            onClick={() => setFit(s.id)}
            className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-200 aria-pressed:border-sky-400 aria-pressed:bg-sky-400/10"
          >
            {t('compare.fit', { name: byId.get(s.id)?.object.name })}
          </button>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 w-full rounded-2xl border border-slate-800 bg-slate-950"
        role="img"
        aria-label={t('compare.sizesTitle')}
      >
        {circles.map((c) => {
          const item = byId.get(c.id)!;
          return (
            <g key={c.id}>
              {c.tooSmall ? (
                // A marker only; the names are listed under the picture (they'd overlap here).
                <circle cx={c.cx} cy={c.cy} r={2} fill={rgb(item.temperature_k)} />
              ) : (
                <>
                  <circle
                    cx={c.cx}
                    cy={c.cy}
                    r={c.r}
                    fill={rgb(item.temperature_k)}
                    opacity={0.92}
                  />
                  {/* A giant's centre is off the picture: label it just inside its visible edge. */}
                  <text
                    x={c.cx < W ? c.cx : c.cx - c.r + 10}
                    y={c.cx < W ? H * 0.95 : c.cy}
                    textAnchor={c.cx < W ? 'middle' : 'start'}
                    fontSize="13"
                    fill={c.cx < W ? 'rgb(226 232 240)' : 'rgb(15 23 42)'}
                  >
                    {item.object.name}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      {circles.some((c) => c.tooSmall) && (
        <p className="mt-2 text-xs text-slate-400">
          {t('compare.tooSmallList', {
            names: circles
              .filter((c) => c.tooSmall)
              .map((c) => byId.get(c.id)!.object.name)
              .join(', '),
          })}
        </p>
      )}
      {missing.length > 0 && (
        <p className="mt-2 text-xs text-slate-400">
          {t('compare.noRadius', { names: missing.map((m) => m.object.name).join(', ') })}
        </p>
      )}
    </section>
  );
}

function TemperatureBar({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const known = items.filter((i) => i.temperature_k != null);
  // The bar is coloured by the blackbody colour at each temperature (dark below ~1500 K, where a
  // blackbody gives off almost no visible light).
  const stops = Array.from({ length: 24 }, (_, k) => {
    const pos = k / 23;
    const kelvin = T_AXIS_MIN * (T_AXIS_MAX / T_AXIS_MIN) ** pos;
    return `${kelvin < 1500 ? 'rgb(30 27 40)' : rgb(kelvin)} ${(pos * 100).toFixed(1)}%`;
  });
  if (known.length === 0) return null;
  return (
    <section aria-labelledby="temps-title" className="mt-16">
      <h3 id="temps-title" className="headline-lg text-slate-50">
        {t('compare.tempsTitle')}
      </h3>
      <p className="mt-1 text-xs text-slate-400">{t('compare.tempsHelp')}</p>
      <div
        className="relative mt-10 h-4 rounded-full"
        style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }}
      >
        {known.map((i) => (
          <div
            key={i.object.id}
            className="absolute -top-8 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${temperaturePosition(i.temperature_k!) * 100}%` }}
          >
            <span className="text-[11px] whitespace-nowrap text-slate-200">{i.object.name}</span>
            <span aria-hidden="true" className="mt-0.5 h-6 w-0.5 bg-white" />
          </div>
        ))}
      </div>
      {/* Tick labels sit at their true positions on the logarithmic axis. */}
      <div className="relative mt-1 h-4 text-[11px] text-slate-400">
        {[100, 1000, 10000].map((k) => (
          <span
            key={k}
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: `${temperaturePosition(k) * 100}%` }}
          >
            {formatSignificant(k, lang, 2)} {t('units.kelvin')}
          </span>
        ))}
      </div>
    </section>
  );
}
