/** The objects picked for comparison, shown as chips above the mode bar, plus "Compare". */
import { useTranslation } from 'react-i18next';

import { useNameOf } from '../../lib/localNames';
import { useObject } from '../../lib/queries';
import { navigate } from '../../lib/route';
import { useAppStore } from '../../state/store';

function Chip({ id }: { id: string }) {
  const { t } = useTranslation();
  const object = useObject(id);
  const nameOf = useNameOf();
  const toggleCompare = useAppStore((s) => s.toggleCompare);
  const name = object.data ? nameOf(id, object.data.name) : '…';
  return (
    <span className="flex items-center gap-1 rounded-full bg-violet-400/15 py-1 pr-1 pl-3 text-xs text-violet-100">
      {name}
      <button
        type="button"
        onClick={() => toggleCompare(id)}
        aria-label={t('compare.remove', { name })}
        className="rounded-full px-1.5 text-violet-200 hover:text-white"
      >
        ×
      </button>
    </span>
  );
}

export function CompareTray() {
  const { t } = useTranslation();
  const ids = useAppStore((s) => s.compareIds);
  if (ids.length === 0) return null;
  return (
    <div
      role="region"
      aria-label={t('compare.title')}
      className="pointer-events-auto absolute bottom-16 left-3 z-30 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 rounded-2xl border border-violet-400/30 bg-slate-950/90 p-2 backdrop-blur md:max-w-md"
    >
      {ids.map((id) => (
        <Chip key={id} id={id} />
      ))}
      <button
        type="button"
        disabled={ids.length < 2}
        onClick={() => navigate({ page: 'compare', ids })}
        title={ids.length < 2 ? t('compare.needTwo') : undefined}
        className="rounded-full bg-violet-400 px-3 py-1 text-xs font-semibold text-slate-950 disabled:bg-slate-700 disabled:text-slate-400"
      >
        {t('compare.go', { count: ids.length })}
      </button>
    </div>
  );
}
