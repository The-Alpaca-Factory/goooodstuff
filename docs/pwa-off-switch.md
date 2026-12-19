# Switch off a bad service worker in production

Use this when the service worker (ADR 0015) causes harm on production: a blank page, a stale app that does not update, a wrong cached page, or a loop. The off switch ships a worker that removes itself and every cache it made. Users get the normal website on their next visit.

## Before you start

- Confirm the cause is the worker. Open the site in a private window. If the problem is gone there, the worker is the likely cause.
- If you can, roll back the Worker first: `bunx wrangler rollback --env production`. A rollback brings back the old files. It does not remove a bad worker that is already in browsers, because the browser keeps the old `sw.js` until it checks for a new one. Use the off switch for that.

## Steps

0. Rehearse on dev first. In Settings, Environments, `dev`, add `VITE_SW_KILL_SWITCH=true`, run the dev deploy, and open the dev app on a phone or browser that has the worker. Confirm the worker and the caches are gone (step 5). Then delete the variable from `dev` and deploy again, and confirm the normal worker returns.
1. To test first, build locally: `VITE_SW_KILL_SWITCH=true bun run build`. Then check that `dist/sw.js` is the small self-removing worker.
2. In GitHub, open Settings, Environments, `production`, and add the variable `VITE_SW_KILL_SWITCH` with the value `true`. Never set it at repo level (AGENTS.md rule 8). The deploy workflow passes it to the build.
3. Run the `Deploy production` workflow again for the current release tag. The build reads the variable and publishes the self-removing `sw.js`.
4. Run the smoke check against production: `bun scripts/smoke-check.ts https://<production-url>`. It must pass: `/sw.js` has status 200, a JavaScript content type and `Cache-Control: no-cache`. A long cache on `/sw.js` stops the fix from reaching phones.
5. Check a phone that had the old worker. Open the app. The kill worker installs, deletes every cache, unregisters itself and reloads the page once. In the browser dev tools, Application, Service Workers must list none, and Cache Storage must be empty.
6. Keep the variable at `true`. Registration stays in the app on purpose: a browser that still has the old worker fetches the new `sw.js` on its next visit and removes it. Wait at least 30 days, which covers most returning Users.

## What the off switch does not remove

- **Offline Tickets and saved data in the page.** The kill worker clears the caches. Data in `localStorage` and IndexedDB stays until the User signs out or clears it.
- **Push subscriptions.** The browser drops the subscription when the worker unregisters. The Worker deletes the row on the next 404 or 410 answer from the push service (ADR 0016).

## Switch the worker back on

1. Fix the cause and add a test that catches it.
2. Delete the `VITE_SW_KILL_SWITCH` variable from the `production` environment.
3. Run `Deploy production` with a release tag that has the fix. Users with the kill worker get the normal worker on their next visit, because it is a new `sw.js`.
4. Run `docs/pwa-device-checklist.md` steps 6 and 8 on a phone.

## If the fix does not reach a phone

- Check that `/sw.js` is not cached by Cloudflare or a proxy: the response must have `Cache-Control: no-cache`.
- Ask the User to open the site and close every tab and the installed app, then open it again. A new worker takes over only when no window uses the old one.
- As a last step, the User can clear the site data in the browser settings, or uninstall and install the app again.
