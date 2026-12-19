import { createUpdateChecker } from './updateChecks';
import {
  markReloadSuggested,
  markUpdateWaiting,
  noteForeground,
} from './updateState';
import {
  checkForServiceWorkerUpdate,
  registerServiceWorker,
} from './serviceWorker';

// Registers the worker and keeps asking for a new one: at start-up, on return to the foreground,
// when the network comes back and every hour. The checker enforces the gap between asks.
export async function startUpdateDetection(): Promise<void> {
  const checker = createUpdateChecker({ check: checkForServiceWorkerUpdate });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    noteForeground();
    checker.request();
  });
  window.addEventListener('online', () => checker.request());
  await registerServiceWorker({
    onUpdateReady: markUpdateWaiting,
    onOtherTabUpdated: markReloadSuggested,
  });
  checker.start();
}
