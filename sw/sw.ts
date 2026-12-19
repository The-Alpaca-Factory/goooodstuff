/// <reference lib="webworker" />
import { cacheNames, clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';
import {
  isListingPhoto,
  isNavigationExcluded,
  LISTING_PHOTO_CACHE,
  LISTING_PHOTO_MAX_AGE_SECONDS,
  LISTING_PHOTO_MAX_ENTRIES,
  NAVIGATION_TIMEOUT_MS,
} from './rules';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

const BASE = import.meta.env.BASE_URL;

// A new worker waits. The page sends SKIP_WAITING (see src/pwa/serviceWorker.ts) when the Guest agrees to update.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

clientsClaim();
cleanupOutdatedCaches();

// Drop any cache this worker does not own, such as the photo cache of an older version.
self.addEventListener('activate', (event) => {
  // #447 must add its own cache name here, or this handler deletes it.
  const keep = new Set<string>([cacheNames.precache, LISTING_PHOTO_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)),
        ),
      ),
  );
});

// Hashed JS and CSS, fonts, icons and the HTML fallback. Precached assets are served cache first.
precacheAndRoute(self.__WB_MANIFEST);

// Network first for pages: the Worker puts live cards and the hero into the HTML (ADR 0009), so a page is never stored.
// Only a failed or slow (over 4 seconds) network falls back to the precached shell.
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' && !isNavigationExcluded(url.pathname, BASE),
  async ({ request }) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS);
    try {
      return await fetch(request, { signal: controller.signal });
    } catch {
      return (await matchPrecache('index.html')) ?? Response.error();
    } finally {
      clearTimeout(timer);
    }
  },
);

registerRoute(
  ({ url, request }) =>
    request.destination === 'image' &&
    isListingPhoto(url, self.location.origin),
  new StaleWhileRevalidate({
    cacheName: LISTING_PHOTO_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        // Opaque cross-origin entries count as about 7 MB of quota each, so drop them when the quota runs out.
        purgeOnQuotaError: true,
        maxEntries: LISTING_PHOTO_MAX_ENTRIES,
        maxAgeSeconds: LISTING_PHOTO_MAX_AGE_SECONDS,
      }),
    ],
  }),
);
