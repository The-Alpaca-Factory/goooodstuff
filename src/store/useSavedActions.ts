import { useCallback } from 'react';
import type { SetPersistedState } from './storeActionDeps';

export function useSavedActions(setState: SetPersistedState) {
  const toggleSave = useCallback(
    (slug: string): void => {
      setState((prev) => {
        const exists = prev.savedSlugs.includes(slug);
        const savedSlugs = exists
          ? prev.savedSlugs.filter((s) => s !== slug)
          : [...prev.savedSlugs, slug];
        return { ...prev, savedSlugs };
      });
    },
    [setState],
  );

  return { toggleSave };
}
