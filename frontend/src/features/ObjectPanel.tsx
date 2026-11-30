/**
 * Details of the selected object (spec 6.1 "Object page / side panel"): distance with uncertainty
 * and source, physical properties, exoplanet discovery info; every number can show its source.
 */
import { useTranslation } from 'react-i18next';

import { formatSignificant } from '../i18n/format';
import type { CelestialObject } from '../lib/api';
import { useNameOf } from '../lib/localNames';
import { referenceFor, useDistance, useObject } from '../lib/queries';
import { navigate } from '../lib/route';
import { useAppStore } from '../state/store';
import { useChooseObject, useLanguage, useMapIndex } from './navigation';
import { KIND_ICON } from './icons';
import { DistanceValue, LightTravel, Row, Unknown } from './Value';

function sourceOf(object: CelestialObject, field: string): string | null {
  return object.sources.find((s) => s.field === field)?.source ?? null;
}

export function ObjectPanel({ id }: { id: string }) {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const lang = useLanguage();
  const object = useObject(id);
  const reference = object.data ? referenceFor(id, object.data.kind) : null;
  const distance = useDistance(reference, reference ? id : null);
  const host = useObject(
    object.data?.host_id && object.data.host_id !== 'star:sol' ? object.data.host_id : null,
  );
  const mapIndex = useMapIndex();
  const choose = useChooseObject();
  const { select, flyToStar, startDistance, toggleCompare } = useAppStore.getState();
  const inCompare = useAppStore((s) => s.compareIds.includes(id));

  if (object.isPending) return <p className="p-4 text-sm text-slate-300">{t('panel.loading')}</p>;
  if (object.isError) return <p className="p-4 text-sm text-rose-300">{t('panel.error')}</p>;
  const o = object.data;
  const num = (v: number | null | undefined, digits = 3) =>
    v == null ? <Unknown /> : formatSignificant(v, lang, digits);
  const index = mapIndex(o.id, o.host_id);
  const extra = o.extra as Record<string, unknown>;
  // Heading in the interface language; the official name then leads the "also known as" line.
  const shownName = nameOf(o.id, o.name);
  const otherNames = [o.name, ...o.aliases].filter(
    (a, i, all) => a !== shownName && all.indexOf(a) === i,
  );

  return (
    <article aria-labelledby="object-title" className="p-4">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-wide text-sky-300 uppercase">
            <span aria-hidden="true">{KIND_ICON[o.kind]} </span>
            {t(`kind.${o.kind}`)}
          </p>
          <h2
            id="object-title"
            className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-slate-50"
          >
            {shownName}
          </h2>
          {otherNames.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-400">{otherNames.slice(0, 4).join(' · ')}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => select(null)}
          aria-label={t('panel.close')}
          className="rounded-full px-2 text-lg text-slate-400 hover:text-white"
        >
          ×
        </button>
      </header>

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={index === null}
          onClick={() => index !== null && flyToStar(index)}
          title={index === null ? t('panel.notOnMap') : undefined}
          className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          {t('panel.showOnMap')}
        </button>
        <button
          type="button"
          onClick={() => startDistance(o.id)}
          className="rounded-full border border-amber-400/70 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/10"
        >
          {t('panel.measureFrom')}
        </button>
        <button
          type="button"
          aria-pressed={inCompare}
          onClick={() => toggleCompare(o.id)}
          className="rounded-full border border-violet-400/70 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-400/10 aria-pressed:bg-violet-400/20"
        >
          {inCompare ? t('compare.added') : t('compare.add')}
        </button>
        {o.kind === 'star' && o.id !== 'star:sol' && index !== null && (
          <button
            type="button"
            onClick={() => navigate({ page: 'sky-from', id: o.id })}
            className="rounded-full border border-sky-400/60 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-400/10"
          >
            {t('skyFrom.button')}
          </button>
        )}
      </div>

      <dl>
        {reference && (
          <Row
            label={
              reference === 'star:sol' ? t('panel.distanceFromSun') : t('panel.distanceFromEarth')
            }
            source={sourceOf(o, 'distance') ?? (distance.data ? 'jpl_horizons' : null)}
          >
            {distance.isPending ? (
              t('panel.loading')
            ) : distance.isError ? (
              <Unknown />
            ) : (
              <DistanceValue d={distance.data} />
            )}
          </Row>
        )}
        {distance.data && (
          <p className="pb-2 text-xs text-slate-300">
            <LightTravel d={distance.data} />
          </p>
        )}
        {o.distance_low_confidence && (
          <p role="note" className="mb-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-200">
            {t('panel.lowConfidence')}
          </p>
        )}
        {o.host_id && host.data && (
          <Row label={t('panel.hostStar')}>
            <button
              type="button"
              className="text-sky-300 underline-offset-2 hover:underline"
              onClick={() => choose(host.data.id)}
            >
              {nameOf(host.data.id, host.data.name)}
            </button>
          </Row>
        )}
        <Row label={t('panel.fields.mass')} source={sourceOf(o, 'mass')}>
          {o.mass ? (
            <>
              {num(o.mass.value)} {t(`units.${o.mass.unit}`)}
              {o.mass.kind === 'minimum_mass' && (
                <span className="block text-xs text-slate-400">{t('panel.minimumMass')}</span>
              )}
              {o.mass.kind === 'calculated_mass' && (
                <span className="block text-xs text-amber-200">{t('panel.calculated')}</span>
              )}
            </>
          ) : (
            <Unknown />
          )}
        </Row>
        <Row label={t('panel.fields.radius')} source={sourceOf(o, 'radius')}>
          {o.radius ? (
            <>
              {num(o.radius.value)} {t(`units.${o.radius.unit}`)}
              {o.radius.kind === 'calculated_radius' && (
                <span className="block text-xs text-amber-200">{t('panel.calculated')}</span>
              )}
            </>
          ) : (
            <Unknown />
          )}
        </Row>
        <Row label={t('panel.fields.temperature')} source={sourceOf(o, 'temperature_k')}>
          {o.temperature_k == null ? (
            <Unknown />
          ) : (
            <>
              {num(o.temperature_k, 4)} {t('units.kelvin')}
              {o.temperature_kind === 'equilibrium' && (
                <span className="block text-xs text-slate-400">{t('panel.equilibrium')}</span>
              )}
            </>
          )}
        </Row>
        {o.kind === 'star' && (
          <>
            <Row label={t('panel.fields.spectralType')} source={sourceOf(o, 'spectral_type')}>
              {o.spectral_type ?? <Unknown />}
            </Row>
            <Row label={t('panel.fields.apparentMag')} source={sourceOf(o, 'apparent_mag')}>
              {num(o.apparent_mag)}
            </Row>
            <Row label={t('panel.fields.absoluteMag')} source={sourceOf(o, 'absolute_mag')}>
              {num(o.absolute_mag)}
            </Row>
            <Row label={t('panel.fields.colorBv')} source={sourceOf(o, 'color_bv')}>
              {num(o.color_bv)}
            </Row>
          </>
        )}
        {o.kind === 'exoplanet' && (
          <>
            <Row label={t('panel.fields.discovered')} source="exoplanet_archive">
              {extra.discovery_year ? (
                t('panel.discoveredBy', {
                  year: extra.discovery_year,
                  method: extra.discovery_method ?? '?',
                })
              ) : (
                <Unknown />
              )}
            </Row>
            <Row label={t('panel.fields.orbitalPeriod')} source="exoplanet_archive">
              {typeof extra.orbital_period_days === 'number' ? (
                t('panel.days', { value: formatSignificant(extra.orbital_period_days, lang, 4) })
              ) : (
                <Unknown />
              )}
            </Row>
          </>
        )}
      </dl>
    </article>
  );
}
