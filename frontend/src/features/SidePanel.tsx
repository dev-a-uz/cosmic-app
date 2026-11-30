/**
 * Holds the distance tool and the object details. Desktop: a panel on the right. Phone: a bottom
 * sheet (spec 7) that can be collapsed to a handle so the map stays usable.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useNameOf } from '../lib/localNames';
import { useObject } from '../lib/queries';
import { useAppStore } from '../state/store';
import { DistancePanel } from './DistancePanel';
import { ObjectPanel } from './ObjectPanel';

export function SidePanel() {
  const { t } = useTranslation();
  const selectedId = useAppStore((s) => s.selectedId);
  const distanceA = useAppStore((s) => s.distance.a);
  const selected = useObject(selectedId);
  const nameOf = useNameOf();
  const label = selected.data ? nameOf(selected.data.id, selected.data.name) : t('distance.title');
  const [collapsed, setCollapsed] = useState(false);
  if (!selectedId && !distanceA) return null;

  return (
    <aside
      aria-label={label}
      className={[
        'pointer-events-auto absolute z-30 overflow-y-auto border-slate-800 bg-slate-950/92 shadow-2xl backdrop-blur',
        // Phone: bottom sheet above the mode bar.
        'inset-x-0 bottom-14 max-h-[55dvh] rounded-t-2xl border-t',
        // Desktop: right-hand panel under the header.
        'md:inset-x-auto md:top-20 md:right-3 md:bottom-16 md:max-h-none md:w-96 md:rounded-2xl md:border',
        collapsed ? 'max-md:max-h-12 max-md:overflow-hidden' : '',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
        aria-label={label}
        className="flex w-full justify-center pt-2 pb-1 md:hidden"
      >
        <span aria-hidden="true" className="h-1.5 w-10 rounded-full bg-slate-600" />
      </button>
      <DistancePanel />
      {selectedId && <ObjectPanel id={selectedId} />}
    </aside>
  );
}
