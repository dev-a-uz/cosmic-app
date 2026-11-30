/**
 * The distance tool (spec 6.1): pick A and B (search or tap on the map), see the distance in an
 * auto-chosen unit with its uncertainty and light-travel time. The map draws a line between them.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../lib/api';
import { useNameOf } from '../lib/localNames';
import { useDistance, useObject } from '../lib/queries';
import { useAppStore } from '../state/store';
import { useMapIndex } from './navigation';
import { DistanceValue, LightTravel } from './Value';

export function DistancePanel() {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const { a, b, choosingB } = useAppStore((s) => s.distance);
  const objectA = useObject(a);
  const objectB = useObject(b);
  const result = useDistance(a, b);
  const mapIndex = useMapIndex();
  const { clearDistance, flyToFit } = useAppStore.getState();

  const ia = mapIndex(a, objectA.data?.host_id);
  const ib = mapIndex(b, objectB.data?.host_id);

  // When both ends are known, frame them so the line is visible.
  useEffect(() => {
    if (result.isSuccess && ia !== null && ib !== null && ia !== ib) flyToFit(ia, ib);
  }, [result.isSuccess, ia, ib, flyToFit]);

  if (!a) return null;
  // 422 = one of the two has no known distance. Name it, in the user's language.
  const unknownNames = [objectA.data, objectB.data]
    .filter(
      (o) => o && o.distance_pc == null && !o.id.includes(':sol:') && o.id !== 'moon:earth:moon',
    )
    .map((o) => nameOf(o!.id, o!.name))
    .join(', ');
  const errorDetail =
    result.error instanceof ApiError && result.error.status === 422 ? unknownNames || null : null;

  return (
    <section
      aria-labelledby="distance-title"
      className="border-b border-slate-800 p-4"
      aria-live="polite"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2
          id="distance-title"
          className="text-sm font-semibold tracking-wide text-amber-200 uppercase"
        >
          {t('distance.title')}
        </h2>
        <button
          type="button"
          onClick={clearDistance}
          className="text-xs text-slate-400 hover:text-white"
        >
          {t('distance.clear')}
        </button>
      </div>
      <p className="text-sm text-slate-200">
        <span className="text-slate-400">{t('distance.from')}:</span>{' '}
        {objectA.data ? nameOf(objectA.data.id, objectA.data.name) : '…'}
      </p>
      <p className="text-sm text-slate-200">
        <span className="text-slate-400">{t('distance.to')}:</span>{' '}
        {b ? (objectB.data ? nameOf(objectB.data.id, objectB.data.name) : '…') : '—'}
      </p>
      {choosingB && (
        <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-100">
          {t('distance.chooseB')}
        </p>
      )}
      {b && (
        <div className="mt-3">
          {result.isPending && <p className="text-sm text-slate-300">{t('distance.loading')}</p>}
          {result.isError && (
            <p className="text-sm text-rose-300">
              {errorDetail ? t('distance.unknown', { detail: errorDetail }) : t('distance.error')}
            </p>
          )}
          {result.data && (
            <>
              <p className="text-[32px] leading-tight font-semibold tracking-[-0.025em] text-slate-50">
                <DistanceValue d={result.data} />
              </p>
              <p className="mt-1 text-xs text-slate-300">
                <LightTravel d={result.data} />
              </p>
              {result.data.low_confidence && (
                <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-200">
                  {t('panel.lowConfidence')}
                </p>
              )}
              {result.data.uncertainty && (
                <p className="mt-2 text-xs text-slate-400">{t('distance.method')}</p>
              )}
              {ia !== null && ib !== null && (
                <button
                  type="button"
                  onClick={() => flyToFit(ia, ib)}
                  className="mt-3 rounded-full border border-amber-400/70 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/10"
                >
                  {t('distance.showBoth')}
                </button>
              )}
              {result.data.notices.length > 0 && (
                <p className="mt-2 text-xs text-amber-200">{t('distance.stale')}</p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
