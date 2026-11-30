import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getHealth } from '../lib/api';

type Status = 'checking' | 'ok' | 'down';

const DOT_COLOR: Record<Status, string> = {
  checking: 'bg-amber-300',
  ok: 'bg-emerald-400',
  down: 'bg-rose-400',
};

/** Small "is the backend up?" indicator. Replaced by TanStack Query in Stage 4. */
export function HealthBadge() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(() => setStatus('ok'))
      .catch((error: unknown) => {
        // An abort just means the component unmounted (or StrictMode re-ran the effect).
        if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus('down');
      });
    return () => controller.abort();
  }, []);

  return (
    <p role="status" className="flex items-center gap-2 text-xs text-slate-300">
      <span aria-hidden="true" className={`size-2 rounded-full ${DOT_COLOR[status]}`} />
      {t(`health.${status}`)}
    </p>
  );
}
