import { isAnalyticsConsented } from '../services/analytics';

const KEY = 'goooodstuff_update_applied_v1';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// Set on the Update tap, read after the reload: only a real update counts, and the SDK has time to load.
// Without consent nothing is stored.
export function markUpdateApplied(
  consented: () => boolean = isAnalyticsConsented,
  store: Pick<Storage, 'setItem'> | null = storage(),
): void {
  if (!consented()) return;
  try {
    store?.setItem(KEY, '1');
  } catch {
    // Without storage the event is skipped
  }
}

export function takeUpdateApplied(
  store: Pick<Storage, 'getItem' | 'removeItem'> | null = storage(),
): boolean {
  try {
    if (store?.getItem(KEY) !== '1') return false;
    store.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
