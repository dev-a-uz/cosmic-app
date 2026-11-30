/**
 * "Sky from a star" (spec 6.2): the map with the camera standing on a star. This banner says
 * where you are, what to look for (the Sun is labelled, constellations change shape) and how to
 * get back.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatSignificant } from '../i18n/format';
import { useNameOf } from '../lib/localNames';
import { useObject } from '../lib/queries';
import { navigate } from '../lib/route';
import { useLanguage } from './navigation';

const LY_PER_PC = 3.2615637771674333;

export function SkyFromBanner({ id }: { id: string }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const star = useObject(id);
  const nameOf = useNameOf();
  const name = star.data ? nameOf(id, star.data.name) : '…';
  const ly = star.data?.distance_pc != null ? star.data.distance_pc * LY_PER_PC : null;
  // The banner covers part of the sky, so it can shrink to a small pill (reopened per star).
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [id]);

  if (hidden) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 flex justify-center px-4">
        <button
          type="button"
          onClick={() => setHidden(false)}
          className="pointer-events-auto rounded-full border border-white/10 bg-slate-950/75 px-4 py-2 text-[14px] text-slate-100 backdrop-blur-xl hover:bg-slate-900"
        >
          {t('skyFrom.show')} · {name}
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 flex justify-center px-4">
      <div className="pointer-events-auto max-w-xl rounded-3xl border border-white/10 bg-slate-950/75 px-6 py-5 text-center backdrop-blur-xl">
        <p className="eyebrow text-sky-300">{t('skyFrom.eyebrow')}</p>
        <h2 className="headline-lg mt-1 text-slate-50">{t('skyFrom.title', { name })}</h2>
        {ly !== null && (
          <p className="mt-1 text-[13px] text-slate-400">
            {t('skyFrom.distance', { ly: formatSignificant(ly, lang, 3) })}
          </p>
        )}
        <p className="lead mt-3 text-[15px]">{t('skyFrom.help')}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => navigate({ page: 'map' })}
            className="rounded-full bg-white/10 px-4 py-2 text-[14px] font-medium text-white hover:bg-white/20"
          >
            ← {t('skyFrom.exit')}
          </button>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="rounded-full border border-white/15 px-4 py-2 text-[14px] text-slate-200 hover:bg-white/10"
          >
            {t('skyFrom.hide')}
          </button>
          {id !== 'star:hip:70890' && (
            <button
              type="button"
              onClick={() => navigate({ page: 'sky-from', id: 'star:hip:70890' })}
              className="rounded-full border border-white/15 px-4 py-2 text-[14px] text-slate-200 hover:bg-white/10"
            >
              {t('skyFrom.tryProxima')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
