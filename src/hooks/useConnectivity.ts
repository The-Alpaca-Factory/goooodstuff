import { useSyncExternalStore } from 'react';
import { connectivity } from '../lib/connectivity';

export function useConnectivity() {
  return useSyncExternalStore(
    connectivity.subscribe,
    connectivity.getSnapshot,
    connectivity.getSnapshot,
  );
}

// The one hook for "is the phone online". Disable network actions with it; do not queue them.
export function useOnline(): boolean {
  return useConnectivity().online;
}
