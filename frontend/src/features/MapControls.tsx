/** Layer toggles and "back to the Sun" (spec 6.1: toggle layers). */
import { useTranslation } from 'react-i18next';

import { useAppStore } from '../state/store';

export function MapControls() {
  const { t } = useTranslation();
  const layers = useAppStore((s) => s.layers);
  const { toggleLayer, flyHome, select } = useAppStore.getState();

  const toggle = (key: keyof typeof layers, label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
      <input
        type="checkbox"
        checked={layers[key]}
        onChange={() => toggleLayer(key)}
        className="accent-sky-400"
      />
      {label}
    </label>
  );

  return (
    <div className="pointer-events-auto absolute top-20 left-3 z-20 flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 p-3 backdrop-blur">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-[11px] tracking-wide text-slate-400 uppercase">
          {t('map.layers')}
        </legend>
        {toggle('names', t('map.names'))}
        {toggle('exoplanetHosts', t('map.exoplanetHosts'))}
      </fieldset>
      <button
        type="button"
        onClick={() => {
          select(null);
          flyHome();
        }}
        className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800"
      >
        ☉ {t('map.home')}
      </button>
    </div>
  );
}
