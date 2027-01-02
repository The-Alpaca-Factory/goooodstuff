# Goooodstuff — Thailand Local Discovery & Booking MVP

> **Go Out. Find Out.** — A mobile-first web platform for discovering, booking, and hosting independent local gatherings across Bangkok and Thailand.

## Overview

Goooodstuff connects **Guests** with verified independent **Hosts** and **Studios** running workshops, supper clubs, rooftop sessions, heritage walks, and outdoor outings across Thailand. The Production MVP runs on **React 19 + TypeScript + Vite + Supabase** (Auth, Postgres with Row-Level Security, and Storage) and server code on a **Cloudflare Worker** with direct **Static PromptPay QR** + **Transfer Slip** verification and atomic **Seat Hold** guarantees.

## Tech Stack

- **Package manager**: Bun (Bun installs packages and runs scripts; `tsc` and `vite` still run on Node.js)
- **Local state**: the `goooodstuff_poc_v1` `localStorage` key will keep only a visitor's Saved Listings and the analytics consent (#385); everything else, including a signed-in User's Saved Listings (`saved_listings`), is in Supabase. `goooodstuff_saved_move_v1` holds the device's Saved Listings, also those on their way to an account; `savedSlugs` in the first key is a copy for a rollback (`docs/adr/0023-saved-listings-in-the-account.md`)
- **Frontend**: React 19 + TypeScript + Vite + TanStack Form + Tailwind CSS v4 (`Instrument Serif`, `DM Sans`, `Caveat`)
- **Routing**: `react-router-dom` v7 (canonical `/listings/:slug` routes + legacy `/activity/:slug` redirects)
- **Backend**: Supabase Postgres + Auth (Email OTP / Magic Link / Password + Google OAuth; Facebook and LINE are on in dev only) + Storage (`listing-covers`, `promptpay-qrs-private`, `transfer-slips`); server code on the Cloudflare Worker under `/api/*` (`/api/notify/host-verification`, `/api/notify/booking-lifecycle`, `GET /api/health`), see `docs/adr/0008-server-code-on-cloudflare-workers.md`
- **Notifications**: in-app **Notification** rows, and Web Push for **Booking** events (`docs/adr/0016-web-push-direct-from-the-worker.md`). Push is on in dev and off in production, which has no `VAPID_*` Worker secrets yet. The app sends no transactional email: no `RESEND_API_KEY` is set, so the Worker email path only logs a dry run (#595). Supabase Auth sends its own emails (sign-in codes, magic links, password resets) through Brevo SMTP
- **Testing**: Vitest unit tests (`bun run test`) + Vitest SQL/RLS integration suite (`bun run test:integration`) + Playwright multi-role E2E suite (`bun run test:e2e`)

## Quickstart (Local Development)

Prerequisites: [Bun](https://bun.sh) (the version in the `packageManager` field of `package.json`) and Node.js 22 or later. The Node.js version is set in `.nvmrc`, so `nvm use` selects it.

```bash
bun install
cp .env.example .env.local
# Run `supabase start`, then fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
# (plus SUPABASE_SERVICE_ROLE_KEY for tests/seeding). The dev server and build
# stop with an error when the two VITE_SUPABASE_* values are missing.
bun run dev
```

Lint the code (Oxlint with the React hooks rules) and format it (Oxfmt):

```bash
bun run lint
bun run format        # or `bun run format:check` to check only
```

Build for production and preview locally:

```bash
bun run build
bun run preview
```

Run tests:

```bash
# Unit tests in tests/unit/ (no Supabase needed)
bun run test

# SQL / RLS / RPC integration suite against linked Supabase Postgres
bun run test:integration

# Playwright browser E2E suite at 390 x 844 (lifecycle + back navigation).
# Needs a local Supabase and .env.local (see AGENTS.md); CI runs it as the E2E workflow.
bun run test:e2e
# The PWA specs (pwa*.spec.ts and push*.spec.ts) run only with E2E_TARGET=worker, against the built app.
```

## Production MVP Setup & Deployment

### 1. Supabase Database Migrations & Storage Buckets

Link your Supabase project and push every migration in `supabase/migrations/`, which provision tables, RLS policies, atomic RPCs, and the Storage buckets (`listing-covers`, private `promptpay-qrs-private` and `transfer-slips`, and the closed `promptpay-qrs` that holds older QR images):

```bash
supabase link --project-ref <YOUR_PROJECT_REF>
supabase db push
```

Static PromptPay QRs are private (#512, `docs/adr/0021-private-promptpay-qrs.md`). An environment that holds QR images from before the private bucket needs them copied, once, between two deploys:

1. Deploy a release with the private bucket (#675) and without `202612231400_revoke_public_payment_qr_reads.sql`.
2. Run the copy. It is a dry run unless you pass `--apply`, and it is safe to run again. In a dry run, `To copy` is the number of objects not copied yet:

```bash
SUPABASE_URL=<url> SUPABASE_SERVICE_ROLE_KEY=<key> bun scripts/copy-promptpay-qrs.ts --apply
```

3. Deploy the release that closes the public reads.

If step 2 is skipped, that migration stops with `PromptPay QR image(s) are not in the private bucket yet`, so the deploy fails and the frontend that is live stays. Run the copy, then run the deploy again. An environment with no QR images needs none of this.

If the copy reports `Object not found`, Storage still has the record of that image but has lost the file. A new run cannot copy it, and the migration keeps stopping while a Listing or a Studio uses it or used it before (`listing_promptpay_qrs`). Get the path with `select name from storage.objects where id = '<object>';`, then do one of these:

- If you have the original image, upload it to `promptpay-qrs-private` at the same path.
- If not, first check that the image does not open in the Supabase dashboard (Storage), because a delete cannot be undone. Then delete the record from `promptpay-qrs` there, not with SQL. If a Listing or a Studio still uses the QR, ask the Host to upload it again, because the old reference now shows no image.

Run the copy again, then run the deploy again.

After the migration that adds the PromptPay target columns (#331), run the one-off backfill once per environment. Run the copy above first: the backfill reads only the private bucket, so it reports a QR that is not copied yet as unreadable. It decodes each stored Static PromptPay QR and writes its PromptPay Target. It is a dry run unless you pass `--apply`, and it never changes a QR it cannot decode:

```bash
# SUPABASE_URL (or VITE_SUPABASE_URL for a dry run) and SUPABASE_SERVICE_ROLE_KEY must point at the environment you are backfilling; --apply needs SUPABASE_URL
bun scripts/backfill-promptpay-targets.ts            # dry run: prints a count per outcome
bun scripts/backfill-promptpay-targets.ts --apply    # writes the targets
```

Optionally seed sample Bangkok Studios, Listings, and Sessions into a non-production environment:

```bash
bun run seed:dev
```

To fill the Host place search (feature flag `venue-pin`) with Bangkok places, install the DuckDB CLI (`brew install duckdb`) and run this command. It fills the `places` Storage bucket (about 4,300 small files), not the database. Without it, the search shows only the built-in neighborhoods.

```bash
bun run load:places
```

### 2. Worker API routes & secrets

Server code runs in the Worker (`worker/`), not in Supabase Edge Functions. Only `/`, `/api/*`, `/discover`, `/listings/*`, `/studios/*`, `/ingest/*`, `/sitemap.xml` and `/robots.txt` run the Worker first (`run_worker_first` in `wrangler.jsonc`). For every other path a static asset comes first. With no matching file, the Worker returns the app for a client route, and a 404 that is never cached for a missing file under `/assets/` and the other file folders (`worker/appShell.ts`). For `/discover` the Worker writes the first two listing cards and the listing rows into the HTML (`worker/discover.ts`, `docs/adr/0009-worker-renders-first-discover-cards.md`). It needs `SUPABASE_URL` and `SUPABASE_ANON_KEY`, and serves the plain page when Supabase is slow or fails. For `/studios/:slug` the Worker writes the link preview tags for LINE, Facebook and Twitter into the HTML (`worker/studio.ts`), and serves the plain page when the Studio is not public. A Studio read that is slow or fails gets the brand card. `/listings/:slug` and its date step get a card with the price, the neighborhood and the cover photo (`worker/listing.ts`), and `/` and `/discover` get the brand card (`worker/brandPreview.ts`). A Listing that the public cannot see, or a read that is slow or fails, gets the brand card. A link preview crawler (`worker/linkCrawler.ts`) waits up to 4 seconds for the Listing and Studio reads, and everyone else 1 second. Every HTML page outside the `production` environment, and the date step in every environment, is sent with `X-Robots-Tag: noindex` (`worker/robots.ts`). `/sitemap.xml` lists Discover, every public Listing and every public Studio Schedule on the host of the request, and answers 503 when the read fails; `/robots.txt` is `public/robots.txt` with a `Sitemap` line for that host (`worker/sitemap.ts`). An address with no screen, and a Listing or Studio that the public cannot see, get status 404 and still load the app, which shows its "not found" screen; a read that is slow or fails keeps status 200. A new route in `src/App.tsx` also goes in `worker/appRoutes.ts`, and a unit test fails when the two differ. `/ingest/*` is a cookie-free proxy to PostHog EU for the consent-gated analytics (`src/services/analytics.ts`, `docs/adr/0010-one-posthog-project-for-all-environments.md`): nothing loads or is sent until the visitor accepts, and `navigator.webdriver` browsers never start it.

| Route                                | Who may call it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/notify/host-verification` | The owner of the Studio (`studioId`) for `host_applied`. Platform Admins only for `host_approved` and `host_rejected`. The Studio, recipient and rejection note come from the database, never from the request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /api/bookings/:id/verify-slip` | The Guest of the booking only (RLS on the caller's token). Queues a Slip Check for the stored Transfer Slip. Returns 202 and does nothing while the `slip-check` feature flag is off for the Guest (or PostHog cannot be reached). Never uses the service role key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /api/flags`                     | Anyone. Returns `{ [flag]: boolean }` for the flags in `shared/lib/featureFlags.ts`. A valid access token is evaluated as that User; no token or an invalid one as `anonymous`. Every flag is off when PostHog fails. See `docs/feature-flags.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/push/status`               | Anyone. Returns `{ "enabled": boolean, "publicKey": string or null }`. `enabled` is `true` only when all three `VAPID_*` settings are set; `publicKey` is the key the browser passes to `pushManager.subscribe`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /api/push/subscribe`           | A signed-in User. Body `{ endpoint, keys: { p256dh, auth }, deviceLabel? }`. The endpoint must be HTTPS on an Apple, Google, Mozilla or Microsoft push host. Saves the device through `save_push_subscription` under the caller's token; an endpoint saved by another User moves to the caller only when the keys match the stored ones, otherwise 409. Returns 503 while push is off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST /api/push/unsubscribe`         | A signed-in User. Body `{ endpoint }`. Deletes that device's row, only if it is the caller's (RLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/notify/booking-lifecycle` | The booking Guest for `slip_uploaded` and `guest_cancelled`. The Studio owner or a Platform Admin for `booking_approved`, `booking_rejected`, `session_cancelled` and `booking_refunded`. Each event also needs the matching stored booking status, otherwise 409. Reasons come from the stored booking. `slip_overdue` is refused for users (it is for a future Cron Trigger).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /api/google-maps-link/resolve` | A signed-in User. Body `{ url }`, a `maps.app.goo.gl` or `goo.gl/maps` link. Follows the redirect, never opens Google Maps, and returns `{ pin, name }`; either can be null. Returns 404 while the `venue-pin` flag is off for the caller, 422 when the link opens no place and 502 when Google cannot be reached (ADR 0025).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `POST /api/schedule-import`          | A signed-in Host with an approved Studio (#589). Body `{ "kind": "text", "text" }` (at most 5,000 characters) or `{ "kind": "image", "parts", "gridParts" }`: base64 JPG, PNG or WebP, 1 to 7 parts and 3 grid parts, each at most 512 KB and 1600 px, 1 MB together (small because Workers Free allows 10 ms of CPU). Returns 404 while the `ai-schedule-import` flag is off for the caller. Takes an AI Credit reservation, reads the schedule with Workers AI (ADR 0019) and returns 200 `{ ok, outcome, sessions, titlesWithoutTime, pastDropped, creditsLeft }`, where `outcome` is `drafts`, `only_past` or `no_schedule`; only `drafts` costs a credit. Refusals: 402 `no_ai_credits` (with `resetDate`), 403 `studio_not_approved`, 429 `ai_minute_limit`, `ai_day_limit` or `ai_budget_exhausted`. A failed read returns 502 `import_failed`, and more than 300 dates returns 422 `too_many_dates`; neither costs a credit. It writes no Session, and never stores or logs the input.                                                                                                                               |
| `POST /api/account/delete-empty`     | A signed-in User, only for their own User (the id comes from the token, the body is ignored; send `{}`). Deletes it through `delete_empty_user` with the service role key (Saved Listings do not count, and are deleted with the User), only while onboarding is not finished and the User has no Booking, Studio, review, uploaded file, payment detail read in the last hour or Platform Admin rights (#768). Returns 200 `{ "deleted": true }`, also on a second call, or 409 `{ "error": "user_not_empty" }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST /api/feedback`                 | Anyone (the sheet in the app, #534). Body `{ message, honeypot, openDurationMs, turnstileToken, path, displayMode, analyticsConsent }`; an optional `Authorization: Bearer` token adds identity. Returns 204 and sends one PostHog `survey sent` event for the "Something to tell us?" survey (`FEEDBACK_SURVEY_ID` in `worker/routes/feedback.ts`). 400 `{ error: "invalid" }` for an empty or over-1000-character message, a filled honeypot or an `openDurationMs` (how long the sheet was open, from the client's `performance.now()`) that is not a finite number, is under 3000 or is over 86,400,000 (it does not say which). 403 `{ error: "verification_failed" }` for a missing or bad Turnstile token, or when `TURNSTILE_SECRET_KEY` is unset. 429 `{ error: "rate_limited" }` after 3 messages per 60 seconds per IP and per signed-in user (`FEEDBACK_RATE_LIMITER`). The IP is only the limiter key and never reaches PostHog. The distinct ID is the Supabase user ID only when the token is valid and `analyticsConsent` is true, else a random UUID. Signed-in users also send `role` (`guest` or `host`). |

Both `/api/notify/*` routes answer success and send nothing when the recipient has no email: `booking-lifecycle` returns `provider: "skipped"`, and `host-verification` returns `mode: "skipped"`.

Every route except the two `status` routes and `POST /api/feedback` needs `Authorization: Bearer <Supabase access token>`. The Worker checks the token against the project JWKS (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`), then reads bookings with that token, so RLS decides what the caller can see. A missing or invalid token gets 401. A booking the caller cannot read, or an event the caller may not send, gets 403. On the notify routes, the service role key is used only to read the Guest and Host emails after that check. No `RESEND_API_KEY` is set, so both routes log a dry run and send no email (#595). The booking route also sends Web Push when the `VAPID_*` secrets are set.

Set these as Worker secrets, one set per Worker. Use the dev project's values for `goooodstuff-dev` and production values for `goooodstuff`. Never put a production value on `goooodstuff-dev`.

| Name                        | Needed | Value                                                                                                                  |
| --------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`              | Yes    | `https://<ref>.supabase.co` of that environment's project                                                              |
| `SUPABASE_ANON_KEY`         | Yes    | That project's public anon key                                                                                         |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes    | That project's service role key (reads recipient emails only)                                                          |
| `RESEND_API_KEY`            | No     | Not set. The code still reads it: setting it sends real email through Resend (#595)                                    |
| `EMAIL_FROM`                | No     | Sender for Resend email. No effect while `RESEND_API_KEY` is unset                                                     |
| `ADMIN_NOTIFICATION_EMAIL`  | No     | Where `host_applied` email goes. No effect while `RESEND_API_KEY` is unset                                             |
| `VAPID_PUBLIC_KEY`          | No     | Web Push public key (base64url). The status route gives it to browsers. Push is off unless all three `VAPID_*` are set |
| `VAPID_PRIVATE_KEY`         | No     | Web Push private key (raw base64url). A secret: never in a `VITE_*` value                                              |
| `VAPID_SUBJECT`             | No     | Contact for the push services, `mailto:` or `https:`, for example `mailto:hello@goooodstuff.th`                        |
| `SLIP2GO_SECRET_KEY`        | Yes    | That environment's own Slip2Go secret key (a separate account per environment)                                         |

```bash
bunx wrangler secret put SUPABASE_URL --env dev            # repeat for each name
bunx wrangler secret put SUPABASE_URL --env production
```

**Web Push (#450, ADR 0016).** The Worker sends Web Push straight to the push services with VAPID, using `@block65/webcrypto-web-push` (`worker/push.ts`). Each environment needs its own key pair. Run `bun run vapid:generate`, then set the three values as Worker secrets (`bunx wrangler secret put VAPID_PUBLIC_KEY --env dev`, and the same for `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`). For local `wrangler dev`, pass them as `--var VAPID_PUBLIC_KEY:... --var VAPID_PRIVATE_KEY:... --var VAPID_SUBJECT:...`, because `secrets.required` in `wrangler.jsonc` hides names that `.dev.vars` sets. Without them, push is off: the status route says so, and `sendPush` does nothing and logs nothing. Other code sends a message with `sendPush(ctx, userId, { title, body, path, tag })`. It runs after the response through `waitUntil`, retries a temporary failure once, deletes a subscription on 404 or 410, and logs other failures without the endpoint, the keys or the text.

The project must sign access tokens with its JWT signing keys (an asymmetric key in the JWKS). A project that still uses the legacy shared JWT secret has an empty JWKS and every request gets 401.

Local development: run `supabase start` or point at a dev project, put the same names in a git-ignored `.dev.vars` file, then run `bunx wrangler dev --local` (port 8787; without `--local` it needs a Cloudflare login for the Workers AI binding, and calls the real model) next to `bun run dev`. Vite proxies `/api` to the Worker.

**Languages (#660, ADR 0020).** The app shows Thai or English. Message files are in `shared/i18n/locales/`, one per screen area: add each key to `en/` and `th/`, or the type check fails. The PostHog feature flag `thai-language` turns Thai on: on in dev, off in production until every screen is translated. Locally and in E2E, add `thai-language=true` to `FLAG_OVERRIDES` in `.dev.vars`.

**Slip Check (#320, ADR 0011).** A Worker queue job (`worker/slipCheck.ts`, queue `slip-checks-dev` on dev and `slip-checks` in production) sends the stored Transfer Slip to Slip2Go and records the result in `payment_verifications`. The var `SLIP2GO_API_URL` is set per environment in `wrangler.jsonc`. The PostHog feature flag `slip-check` turns the check on for each Guest (#586, ADR 0018): it is on in dev and off in production, which waits for the PDPA disclosure (#27). Any PostHog failure turns it off, and the Host reviews the slip by hand. Create the queues once with `bunx wrangler queues create slip-checks-dev` and `bunx wrangler queues create slip-checks`, and set `SLIP2GO_SECRET_KEY` before the next deploy, because it is in `secrets.required`. Locally and in E2E, put `SLIP2GO_SECRET_KEY=stub`, `FLAG_OVERRIDES=slip-check=true` and `SLIP_VERIFIER=stub` in `.dev.vars`: the stub never calls Slip2Go and takes its result code from the slip file name (`stub-200402.jpg`) or the `X-Stub-Slip-Code` header. The stub is ignored when `ENVIRONMENT` is `production`.

**Schedule import (#589, ADR 0019).** `POST /api/schedule-import` calls Workers AI through the `AI` binding. The Worker checks the flag, the sign-in and the rate limit, then the `TaskRunner` Durable Object does the rest, because it needs more CPU than Workers Free gives a request (ADR 0024). It answers 503 `unavailable` when the object cannot run. The var `AI_DAILY_NEURON_BUDGET` in `wrangler.jsonc` is 7000 in production and 2000 in dev; PR previews share the dev database, so they share the dev budget. A missing or invalid value refuses every import. Locally and in E2E, put `SCHEDULE_READER=stub` and `FLAG_OVERRIDES=ai-schedule-import=true` in `.dev.vars`: the stub never calls Workers AI and takes its case (`drafts`, `past`, `none`, `invalid` or `fail`) from the `X-Stub-Schedule` header or from `stub:<case>` in the text. The stub works only when `SUPABASE_URL` is local and `ENVIRONMENT` is not `production`.

**Feedback and Turnstile (#581).** `POST /api/feedback` checks a Cloudflare Turnstile token with Siteverify. Set the secret per environment with `bunx wrangler secret put TURNSTILE_SECRET_KEY --env dev` (and `--env production`). For PR previews, also run `bunx wrangler preview base-config secret put TURNSTILE_SECRET_KEY --env dev`. It is not in `secrets.required`, so a missing secret never breaks a deploy: feedback answers 403 until it is set. The public site key goes to the browser as a `VITE_*` value (frontend issue #582). Locally and in E2E, put Cloudflare's always-pass test secret `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA` in `.dev.vars` (the E2E workflow does); the matching test site key is `1x00000000000000000000AA`. The name is in `secrets.required` at the top level of `wrangler.jsonc` only, because `.dev.vars` names that are not listed there are not read. Never declare it under `vars`: a var with a secret's name deletes the secret on deploy. When the `FEEDBACK_RATE_LIMITER` binding is missing, the route answers 503 `{ error: "unavailable" }`.

**Limits and headers.** Every `/api/*` request must be `POST` with `Content-Type: application/json` (415 otherwise) and a body of at most 8 KB (413 otherwise; `/api/schedule-import` takes 1.5 MB). Each signed-in user may make about 10 API calls a minute (the `NOTIFY_RATE_LIMITER` binding in `wrangler.jsonc`), then gets 429 with `Retry-After: 60`. The limit is approximate and counted per Cloudflare location. Do not add a `placement` hint: on dev, with `placement.region` set, the limiter never returned 429. API responses send `Cache-Control: no-store` and `Content-Security-Policy: default-src 'none'`. Security headers for the app itself, including its Content-Security-Policy, are in `public/_headers`. If the app starts loading a new outside origin (a font, an image host, an API), add it to that policy, or the browser blocks it.

**Logs and traces.** Workers Logs and Traces are on for every environment (`observability` in `wrangler.jsonc`). Open the Worker in the Cloudflare dashboard, then **Observability**, or stream live logs with `bunx wrangler tail --env dev`. The Worker logs one JSON object per line through `worker/log.ts`. Never log email addresses, tokens or request bodies. Every line carries a `requestId`, which is the `cf-ray` header, so a log line matches an error event (tag `request_id`) and the ray in the Cloudflare dashboard.

**Health check.** `GET /api/health` returns 200 `{ "status": "ok", "release": "<commit SHA>" }` when the Worker can read from Supabase, and 503 otherwise, so it also catches a paused free-plan Supabase project. Point the uptime monitor at it.

**Error tracking.** PostHog error tracking (`$exception` events), through the same project and `/ingest` proxy as analytics (ADR 0010). One entry point, `captureException` in `src/services/analytics.ts`. Production sends frontend errors only after the visitor accepts analytics. Dev sends them without consent, with autocapture, pageviews and replay off. No key, or `navigator.webdriver`, means nothing loads. The Worker reports its own errors with `fetch` (`worker/errorTracking.ts`), without consent, because they hold no personal data. It reads `POSTHOG_KEY`, `ENVIRONMENT` and `RELEASE` from the vars that the deploy workflows pass. `shared/utils/scrubPii.ts` removes email addresses, Thai phone numbers, URL fragments and auth token params from every `$exception` payload. Events carry `environment` and `release` (the commit SHA) and the Worker's carry `request_id`. The deploy uploads source maps with the PostHog CLI when `POSTHOG_CLI_TOKEN` is set, then deletes every `.map` file before deploy.

**Types.** `worker-configuration.d.ts` is generated from `wrangler.jsonc`. After you change bindings or `secrets.required`, run `bun run cf-typegen` and commit the result.

### Facebook and LINE sign-in

Both are on in dev and off in production and local. The flags `facebook-sign-in` and `line-sign-in` show their buttons (`docs/feature-flags.md`). Each environment uses its own Meta app and LINE channel (ADR 0006). Never commit a key.

| Variable                                    | Value                                            | Read by                          |
| ------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| `SUPABASE_AUTH_EXTERNAL_FACEBOOK_CLIENT_ID` | The Meta app ID                                  | `supabase/config.toml`           |
| `SUPABASE_AUTH_EXTERNAL_FACEBOOK_SECRET`    | The Meta app secret                              | `supabase/config.toml`           |
| `LINE_CHANNEL_ID`                           | The LINE Login channel ID                        | `scripts/setup-line-provider.ts` |
| `LINE_CHANNEL_SECRET`                       | The LINE Login channel secret                    | `scripts/setup-line-provider.ts` |
| `SUPABASE_URL`                              | The project that gets the LINE provider          | `scripts/setup-line-provider.ts` |
| `SUPABASE_SERVICE_ROLE_KEY`                 | That project's service role key (never `VITE_*`) | `scripts/setup-line-provider.ts` |

In both provider consoles, register `https://<ref>.supabase.co/auth/v1/callback` as the redirect URL.

Manual identity linking, which lets one **User** add a second **Sign-in Method**, is `enable_manual_linking` in `supabase/config.toml`. A hosted project gets it from `supabase config push` or the dashboard.

To turn on **Facebook**:

1. Create a Meta app with Facebook Login and register the redirect URL.
2. In `supabase/config.toml`, set `enabled = true` for the environment's Facebook block: `[auth.external.facebook]` for local, `[remotes.goooodstuff-dev.auth.external.facebook]` for dev.
3. Set the two Facebook variables, then run `supabase stop && supabase start` (local) or `supabase config push --remote=<ref>` (hosted). `config push` applies every setting in the file, so read its diff first.
4. For dev, the drift check also needs the client ID: add it as a secret of the `dev` environment and pass it to the **Check Supabase config drift** step in `deploy-dev.yml`, as for Google. The secret is masked, so pass `masked-not-compared`.

To turn on **LINE** (`docs/adr/0022-line-sign-in-through-custom-oauth2-provider.md`):

1. Create a LINE Login channel for a web app and register the redirect URL.
2. Run the script with the four variables set in your shell. It creates the `custom:line` provider, or updates it if it exists:

```bash
node scripts/setup-line-provider.ts
```

The provider is not part of `config.toml`, so the drift check does not see it.

### 3. Promote a Platform Admin User (for `/admin` Host Verification)

Every new **User** starts with `is_admin = false` (guarded by RLS). After your admin user signs up once, promote them directly in the Supabase SQL Editor:

```sql
update public.profiles
set is_admin = true
where email = 'founder@goooodstuff.th';
```

### 4. Hosting and environments

The app runs on Cloudflare Workers with static assets (`wrangler.jsonc`, `public/_headers`). See `docs/adr/0005-cloudflare-workers-static-assets-for-production-hosting.md` and `docs/adr/0006-dev-on-merge-production-on-release-tag.md`.

| Environment | Trigger                                                                                  | Worker                                         | Supabase project   | GitHub environment |
| ----------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------ | ------------------ |
| Dev         | Push to `main` (`.github/workflows/deploy-dev.yml`)                                      | `goooodstuff-dev`                              | `goooodstuff-dev`  | `dev`              |
| PR preview  | Pull request to `main` from this repo (`quality-gate.yml`, then `pr-preview-upload.yml`) | `goooodstuff-dev` Worker Preview `pr-<number>` | `goooodstuff-dev`  | `preview`          |
| Production  | `Deploy production` with a `v*` tag (#119)                                               | `goooodstuff`                                  | `goooodstuff-prod` | `production`       |

The environments are isolated: separate Workers, Supabase projects, Cloudflare API tokens and GitHub environments. Never put a production value in `dev` or at repo level.

**Service worker (#444, ADR 0015).** Production builds and PR previews register `sw.js` (source: `sw/sw.ts`, registration: `src/pwa/serviceWorker.ts`). It precaches the app shell and never caches pages, `/api/*`, Supabase calls or signed URLs. To remove it from every browser, deploy a build with `VITE_SW_KILL_SWITCH=true`: the new `sw.js` clears the caches and unregisters itself. Keep registration in place until the old workers are gone. The steps are in [`docs/pwa-off-switch.md`](docs/pwa-off-switch.md), and the phone test list is in [`docs/pwa-device-checklist.md`](docs/pwa-device-checklist.md).

Each GitHub environment needs:

| Name                     | Kind     | Value                                                                                           |
| ------------------------ | -------- | ----------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`   | Secret   | A token from the **Edit Cloudflare Workers** template, one per environment                      |
| `CLOUDFLARE_ACCOUNT_ID`  | Secret   | The organisation's Cloudflare account ID                                                        |
| `SUPABASE_DB_URL`        | Secret   | That project's Postgres connection string, with its database password                           |
| `SUPABASE_PROJECT_REF`   | Variable | That project's ref                                                                              |
| `VITE_SUPABASE_URL`      | Variable | `https://<ref>.supabase.co`                                                                     |
| `VITE_SUPABASE_ANON_KEY` | Variable | That project's public anon key                                                                  |
| `VITE_POSTHOG_KEY`       | Variable | PostHog EU project key, same in both (optional; no key, no analytics)                           |
| `POSTHOG_CLI_TOKEN`      | Secret   | Optional. A PostHog personal API key that uploads source maps. Without it the upload step skips |
| `POSTHOG_CLI_ENV_ID`     | Variable | Optional. The PostHog project ID for the source map upload                                      |

PR previews run in two steps. The `build` job of `quality-gate.yml` builds the pull request with the repo-level dev `VITE_SUPABASE_*` values, gets no secrets and keeps `dist/` as the `preview-dist` artifact. A preview exists only when the whole quality gate passes. It does not wait for the `Migrations` workflow (`migrations.yml`), which runs in parallel on schema changes. `pr-preview-upload.yml` runs from `main` (`workflow_run`), so a pull request cannot change it. It checks that the build talks only to `SUPABASE_PROJECT_REF`, deploys `dist/` as the Worker Preview `pr-<number>` of the dev Worker (`wrangler preview --env dev`), and updates one comment with the URL. `pr-preview-cleanup.yml` deletes the preview when the pull request is merged or closed (it runs from `main` after the `PR closed` signal workflow, because GitHub blocks `pull_request_target` on public repos by default), and a weekly run deletes any preview of a pull request closed in the last 14 days. Previews read their secrets from the Preview base config (`wrangler preview base-config secret put`), not from the Worker. The `preview` environment is limited to `main` and holds only `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `SUPABASE_PROJECT_REF`. It has no `SUPABASE_DB_URL`, so a preview never applies migrations. When a pull request changes `supabase/migrations/`, the preview comment warns that the preview runs on the current dev schema. Supabase branching (one database per pull request) was not chosen: it costs extra per branch and would need a secret in a job that pull request code can influence. Test schema changes locally with `supabase start` and `supabase db reset`. A change to `pr-preview-upload.yml` takes effect only after it merges.

The `dev` environment also needs these secrets for the config drift check:

| Name                                        | Kind   | Value                                                                                        |
| ------------------------------------------- | ------ | -------------------------------------------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN`                     | Secret | A project-scoped token for `goooodstuff-dev` only, Read only on the permissions listed below |
| `SUPABASE_AUTH_SMTP_USER`                   | Secret | The Brevo SMTP login set in the dev project's dashboard                                      |
| `SUPABASE_AUTH_SMTP_ADMIN_EMAIL`            | Secret | The SMTP sender address set in the dev project's dashboard                                   |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`   | Secret | The Google OAuth client ID set in the dev project's dashboard                                |
| `SUPABASE_AUTH_EXTERNAL_FACEBOOK_CLIENT_ID` | Secret | The Meta app ID set in the dev project's dashboard                                           |

After the smoke check, `deploy-dev.yml` runs `supabase config diff` against the dev project. It writes any difference between `supabase/config.toml` and the hosted settings to the job summary and raises a warning, but never fails the deploy. Values of SMTP settings and credentials are hidden, because the repo is public. The SMTP password and the Google and Facebook secrets are masked by the API and not compared, so they need no secret. CI never runs `supabase config push`, and the token has no write access. To fix drift, update `config.toml` to match the dashboard, or revert the dashboard change.

### Discord announcements

`notify-discord.yml` posts to a shared Discord channel with technical and non-technical readers, so it posts only two things: a release going live, after `deploy-prod.yml` passes its smoke check, and a finished milestone, when `close-milestone.yml` closes it or a person closes it by hand. Failures, dev deploys and pull requests never post. The webhook lives in the repo-level secret `DISCORD_WEBHOOK_URL`: it is a notification URL, not a production credential, and the milestone job cannot read the `production` environment. Without the secret, nothing posts and nothing fails. To preview a message, run the workflow by hand: `gh workflow run notify-discord.yml -f kind=milestone -f milestone=<number>` prints it to the job log, because `dry_run` defaults to true.

`config diff` reads one endpoint, `GET /v2/projects/{ref}/config`, which needs these token permissions at Read only: Project settings, Database, Database config, Network restrictions, Connection pooling, SSL enforcement, Auth config, Data API config, Realtime config and Storage config ([permission table](https://supabase.com/docs/guides/platform/personal-access-tokens)). Leave everything else at No access. Database Read only also allows read-only SQL, so the token can read dev data; it can never write. A token's permissions cannot be edited: to change them or renew it, generate a new token and replace the secret.

A deploy runs the quality gate and the `Migrations` workflow in parallel, and its `deploy` job starts only after both pass. It then checks that every value points at `SUPABASE_PROJECT_REF` (`scripts/check-deploy-env.ts`), applies migrations, builds and runs `wrangler deploy --env <environment>`. Roll back with `wrangler rollback --env <environment>`. Migrations never roll back, so keep them backward-compatible.

### Release to production

1. Create the release from `main`: `gh release create vX.Y.Z --target main --generate-notes`.
2. Start the deploy from that tag: `gh workflow run deploy-prod.yml --ref vX.Y.Z -f tag=vX.Y.Z`. The run must start from the tag, because the `production` environment accepts only `v*` tags.
3. The run checks that the tag matches `v*` and is on `main`, runs the quality gate and the migrations on the tag, then waits for a reviewer to approve the `production` environment.
4. After approval it checks the production values, applies migrations to `goooodstuff-prod`, builds, deploys the `goooodstuff` Worker and runs `scripts/smoke-check.ts` against it.

### Roll back production

- Fast: `bunx wrangler rollback --env production` returns the Worker to the previous version.
- Limit: no rollback, on dev or production, can go back past the deploy that added the `TaskRunner` Durable Object class (#884, ADR 0024). Fix an older problem with a revert commit that keeps the class, its export in `worker/index.ts` and `migrations` in `wrangler.jsonc`.
- Durable: run `Deploy production` with the previous tag.
- Migrations never roll back automatically. Fix a bad migration with a new forward migration.

### GitHub Actions minutes

GitHub-hosted runner minutes are free only while this repo is public. If it becomes private, the org's Free plan includes 2,000 Linux minutes a month. The org has a $0 Actions budget with **Stop usage when budget limit is reached** turned on, and alerts at 75%, 90% and 100% go to the org owners and billing managers (**Settings > Billing and licensing > Budgets and alerts**). So a private repo would stop running workflows when the included minutes run out, instead of billing.

To read usage, run `gh api /orgs/The-Alpaca-Factory/settings/billing/usage/summary`. It needs a token with org billing read access. GitHub bills each job as at least 1 full minute, so the number of jobs matters more than how long each one runs.

> **GitHub Pages**: the app no longer deploys there. `.github/workflows/deploy-pages.yml` serves only `.github/pages-redirect/`, which sends old `https://the-alpaca-factory.github.io/goooodstuff/...` links to the same path on the dev Worker.

## Routes

Each screen sets its own tab title, `<page name> | Goooodstuff`, in the App Language (`src/hooks/usePageTitle.ts`). `/` keeps `Goooodstuff — Go Out. Find Out.`.

| Route                    | Screen                                                                                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                      | Gustav loading screen for about 1 second, once per browser session, then `/discover`                                                                                                                                                                                               |
| `/onboarding`            | 2-step Sign Up entry (name & email first, then role chooser branching into Guest or Host onboarding)                                                                                                                                                                               |
| `/onboarding/explore`    | Guest onboarding (interests and favorite Bangkok neighborhoods, or name & email first if visited directly)                                                                                                                                                                         |
| `/onboarding/host`       | Host onboarding to create an unverified **Studio** profile (ready to publish free workshops immediately)                                                                                                                                                                           |
| `/login`                 | Sign in with Email OTP / Magic Link / Password or Google OAuth                                                                                                                                                                                                                     |
| `/discover`              | Public **Discover** feed with live search, category chips, date strip, filters, and `For You` personalization. A signed-out **Visitor** sees a Sign up / Log in bar                                                                                                                |
| `/studios/:slug`         | Public **Studio Schedule**: upcoming **Sessions** of one **Studio** by day, 4 weeks at a time; a tap opens the date step                                                                                                                                                           |
| `/listings/:slug`        | **Listing** detail with photo gallery, metrics, _About_ sheet, and verified **Reviews** (`/activity/:slug` redirects here)                                                                                                                                                         |
| `/listings/:slug/book`   | Step 1 — Live **Session** date/time and seat count selector                                                                                                                                                                                                                        |
| `/listings/:slug/review` | Step 2 — Seat breakdown, total, **Cancellation Policy**, and Thai Phone/LINE contact                                                                                                                                                                                               |
| `/listings/:slug/pay`    | Step 3 — Free `฿0` instant confirmation or paid **Static PromptPay QR** + **Transfer Slip** upload with **Seat Hold**                                                                                                                                                              |
| `/booking/:id/ticket`    | Pending Host Verification status screen -> unlocked notched e-**Ticket** (`GS-XXXXX` + QR) once confirmed                                                                                                                                                                          |
| `/bookings`              | My Bookings (`Upcoming`, `Completed`, `Cancelled`) with >24h self-cancel and refund tracking                                                                                                                                                                                       |
| `/profile`               | User profile, Saved Listings preview, interests, preferences (language, push notifications), and Sign Out                                                                                                                                                                          |
| `/profile/contact`       | Edit Contact Details (display name, Thai phone number, optional LINE ID, and email)                                                                                                                                                                                                |
| `/profile/saved`         | Saved Activities list with category filter chips and sort selector                                                                                                                                                                                                                 |
| `/notifications`         | **Notification** list for the signed-in User (newest 50, unread in bold; a tap marks one read and opens its screen, "Mark all as read" clears the rest); the bell on the **Host** dashboard shows the unread count                                                                 |
| `/host`                  | **Host Studio** dashboard with verification status banner and published/paused **Listings**                                                                                                                                                                                        |
| `/host/studio`           | **Studio** profile editor (name, bio, neighborhood, categories) with current **Host Verification** status                                                                                                                                                                          |
| `/host/verify`           | **Host** Studio verification submission and status screen (unlocks paid **Listings**)                                                                                                                                                                                              |
| `/host/new`              | Create a **Listing** with cover photos, map pin, pricing, **Cancellation Policy**, **Static PromptPay QR**, and **Sessions**                                                                                                                                                       |
| `/host/import-next`      | After a new **Listing** from a **Schedule Import** is saved: create the next workshop of the same schedule. Goes to **Host Studio** when there is none                                                                                                                             |
| `/host/:slug/edit`       | Edit an existing **Listing**, schedule, or PromptPay QR                                                                                                                                                                                                                            |
| `/host/:slug/guests`     | **Host** Guest List — inspect signed **Transfer Slips**, Approve/Reject, Check-In, add **Walk-in Guests**, mark a **Session** **Full** or reopen it, **Mark Refunded**, and export CSV; an optional `?session=<id>` opens it on that **Session**'s date (an unknown id is ignored) |
| `/admin`                 | Platform Admin **Host Verification** queue (review submitted **Studios** and their verification links)                                                                                                                                                                             |

## Contributing

Read [`AGENTS.md`](AGENTS.md) before you change anything. It applies to people and AI agents, and covers:

- The quality gate: the checks that must pass before a change is done.
- The workflow from issue to pull request, branch names (`<type>/<issue-number>-<description>`) and Conventional Commits messages.
- The git hooks in `.githooks/`. `bun install` turns them on. If they do not run, run `bun run prepare`.
- The pull request template and the evidence that each change needs.

`main` deploys to dev on every push, so work on a branch and open a pull request.
