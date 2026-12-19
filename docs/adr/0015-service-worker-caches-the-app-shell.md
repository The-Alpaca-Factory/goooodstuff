---
status: accepted
---

# A Service Worker Caches the App Shell and Nothing Private

The app has no service worker, so a Guest with no signal sees a browser error page instead of the app (#444). We add one worker, built with `vite-plugin-pwa` 2 in `injectManifest` mode on Workbox 7. The worker source is a real file, `sw/sw.ts`, so push handlers (#451) can be added to it. `generateSW` was rejected for that reason. `src/pwa/serviceWorker.ts` is the only registration; it runs after the first render and the load event, in production builds (PR previews too, never the dev server), with the URL and scope taken from the base path. It exposes `onUpdateReady`, `onOfflineReady` and `applyServiceWorkerUpdate()` for #445. The plugin writes no manifest (#442 owns it).

Caching rules. The precache holds the `index.html` fallback, hashed JS and CSS, fonts and icons, and leaves out `public/images/` (3 MB of preset photos); the hashed assets are served cache first. Page loads go to the network first and fall back to the precached shell when the network fails or takes longer than 4 seconds; a page is never stored, because the Worker writes live cards and the hero into `/discover` and `/listings/*` (ADR 0009). Listing photos (public Storage objects and the preset photos) use a cache of at most 60 entries and 7 days. Nothing else is cached: not `/api/*`, `/ingest/*`, Supabase REST or Auth, signed URLs, or any request that is not a GET. Offline Tickets are an explicit copy owned by #447, not a side effect of this cache.

Update rule. A new worker waits until the page sends `SKIP_WAITING` or every window closes; it never takes over on its own, so a page never runs new code against old chunks mid-session. On activate it deletes every cache it does not own.

Off switch. Build with `VITE_SW_KILL_SWITCH=true` to ship a worker that clears every cache, unregisters itself and reloads its pages. Registration stays on, so a browser that has the old worker fetches the new `sw.js` and removes itself. The file `/sw.js` is served with `Cache-Control: no-cache` (`public/_headers`).

The cost is about 1.9 MB of precache on the first visit (about 0.45 MB of it is PostHog, which only loads after consent) and a worker file to keep correct for every deploy. The alternative `workbox-build` directly gave no gain.
