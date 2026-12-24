import { useEffect } from 'react';
import { onRecoverySignal } from '../lib/recoverySignals';

// Runs a failed read again on the next recovery signal. `retry` must be stable.
export function useRetryOnRecovery(
  failed: boolean,
  retry: () => unknown,
): void {
  useEffect(() => {
    if (!failed) return;
    return onRecoverySignal(() => void retry());
  }, [failed, retry]);
}
