import type { Workbox } from 'workbox-window';

export interface ServiceWorkerHooks {
  // A new worker is installed and waiting. Ask the Guest, then call applyServiceWorkerUpdate().
  onUpdateReady?: () => void;
  // The first worker finished precaching, so the shell now opens offline.
  onOfflineReady?: () => void;
}

let workbox: Workbox | undefined;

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
  // A blocked or failed registration leaves the app working without the worker.
  await wb.register().catch(() => undefined);
}

// Tells the waiting worker to take over, then reloads once it controls the page.
export function applyServiceWorkerUpdate(): void {
  const wb = workbox;
  if (!wb) return;
  wb.addEventListener('controlling', () => window.location.reload());
  wb.messageSkipWaiting();
}
