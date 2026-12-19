import type { Workbox } from 'workbox-window';
import { reloadOnce } from './reload';

export interface ServiceWorkerHooks {
  // A new worker is installed and waiting. Ask the Guest, then call applyServiceWorkerUpdate().
  onUpdateReady?: () => void;
  // The first worker finished precaching, so the shell now opens offline.
  onOfflineReady?: () => void;
  // Another tab applied an update, so this tab runs old code. Ask the Guest to reload.
  onOtherTabUpdated?: () => void;
}

let workbox: Workbox | undefined;
const updateAppliedListeners = new Set<() => void>();

export function subscribeUpdateApplied(listener: () => void): () => void {
  updateAppliedListeners.add(listener);
  return () => updateAppliedListeners.delete(listener);
}
let applying = false;

// The only place that registers the worker. Scope and URL follow the base path.
export async function registerServiceWorker(
  hooks: ServiceWorkerHooks = {},
): Promise<void> {
  if (workbox || !('serviceWorker' in navigator)) return;
  const { Workbox } = await import('workbox-window');
  const base = import.meta.env.BASE_URL;
  const wb = new Workbox(`${base}sw.js`, { scope: base });
  workbox = wb;
  wb.addEventListener('waiting', () => hooks.onUpdateReady?.());
  wb.addEventListener('installed', (event) => {
    if (!event.isUpdate) hooks.onOfflineReady?.();
  });
  // The first worker also takes control (clientsClaim); only a swap from an older worker counts.
  // A waiting worker that takes control without our Update means another tab applied it.
  let hadController = navigator.serviceWorker.controller !== null;
  let sawWaiting = false;
  wb.addEventListener('waiting', () => {
    sawWaiting = true;
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applying) {
      reloadOnce({ userInitiated: true });
    } else if (hadController || sawWaiting) {
      hooks.onOtherTabUpdated?.();
    }
    hadController = true;
  });
  // A blocked or failed registration leaves the app working without the worker.
  await wb.register().catch(() => undefined);
}

// Asks the browser to look for a new worker. A failed check (offline) is not an error.
export function checkForServiceWorkerUpdate(): void {
  void workbox?.update().catch(() => undefined);
}

// Tells the waiting worker to take over. This tab reloads once it controls the page.
export function applyServiceWorkerUpdate(): void {
  const wb = workbox;
  if (!wb) return;
  applying = true;
  updateAppliedListeners.forEach((listener) => listener());
  wb.messageSkipWaiting();
}
