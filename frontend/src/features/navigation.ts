/**
 * Glue between "the user chose object X" and the map: select it, and fly to it if it's on the map.
 * Exoplanets aren't drawn themselves, so we fly to their host star.
 */
import { useTranslation } from 'react-i18next';

import { isLanguage, type Language, DEFAULT_LANGUAGE } from '../i18n/language';
import { useStarIds } from '../map/useStarData';
import { useAppStore } from '../state/store';

export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
}

/** Index of the star to show for an object (itself, or its host star), or null if not on the map. */
export function useMapIndex() {
  const ids = useStarIds();
  return (id: string | null, hostId?: string | null): number | null => {
    if (!ids.data || !id) return null;
    return ids.data.indexOf.get(id) ?? (hostId ? (ids.data.indexOf.get(hostId) ?? null) : null);
  };
}

/** What happens when an object is chosen in search (or "Show on map" is pressed). */
export function useChooseObject() {
  const mapIndex = useMapIndex();
  return (id: string, hostId?: string | null) => {
    const store = useAppStore.getState();
    if (store.distance.choosingB && store.distance.a !== id) {
      store.setDistanceB(id);
      return;
    }
    store.select(id);
    const index = mapIndex(id, hostId);
    if (index !== null) store.flyToStar(index);
  };
}
