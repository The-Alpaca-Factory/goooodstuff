---
status: accepted
---

# Server Code on Cloudflare Workers, Data and Auth on Supabase

This replaces the Edge Functions part of ADR 0002. Server code moves from Supabase Edge Functions (Deno) to routes under `/api/*` in the Cloudflare Worker that already serves the frontend (ADR 0005). Postgres, Row-Level Security (RLS), Auth and Storage stay on Supabase. The browser keeps calling Supabase directly for data, so RLS stays the only permission model.

We chose this because the server code is about to grow past the two notification functions: payment provider webhooks (#28), booking confirmations and reminders (#33), the `slip_overdue` reminder that nothing schedules today, and server-rendered share previews (#34). Workers give these Cron Triggers, Queues for retries and same-origin requests, and one `wrangler deploy` ships the frontend and the server code together. With Edge Functions we would need a second deploy target in CI (#132), a separate scheduler and a separate place to render pages. Moving now costs about a day, because only `notify-host-verification` and `notify-booking-lifecycle` (about 720 lines) exist.

## Considered Options

- **Keep Supabase Edge Functions**: one vendor for everything on the server, and it matches ADR 0002. Not chosen because scheduling, retries and server rendering each need another piece, and every deploy needs two targets.
- **The Worker as a full API in front of Supabase**: the browser never calls Supabase. Not chosen. If the Worker forwards the user's token, RLS still decides and the Worker is only an extra hop. If it uses the service role key, the 38 RLS policies must be rewritten as TypeScript checks that the integration tests do not cover. Every request would also go Bangkok → Singapore → back, which is slower than today.

## Rules

- **Authorization stays in Postgres.** A Worker route checks the caller's Supabase access token against the project's JWKS and then calls Supabase with that token, so RLS applies. It does not decide on its own who can see or change a row.
- **The service role key is for system jobs only**: Cron Triggers, Queue consumers and verified provider webhooks. A route that serves a signed-in user never uses it.
- **Data goes through the Supabase API.** A Worker does not open a direct Postgres connection (for example with Hyperdrive) for user requests, because a direct connection skips RLS unless every query sets the user's claims.
- **Secrets live in the Worker's environment**, one set for `goooodstuff-dev` and one for `goooodstuff` (ADR 0006). Production values never go into the `dev` environment.

## Consequences

- `wrangler.jsonc` gets a `main` script, and requests to `/api/*` run the Worker before the static assets.
- #132 (deploy Edge Functions from CI) is no longer needed. Delete `supabase/functions/` and the deployed functions after the port.
- The frontend calls `/api/...` with the user's access token instead of `supabase.functions.invoke(...)` in `src/lib/bookingNotifications.ts` and `src/services/studioService.ts`.
- Local development runs `wrangler dev` next to `supabase start`.
- The exit plan in ADR 0002 changes: server code is tied to Cloudflare Workers instead of Supabase Deno. Data, Auth and Storage keep the same lock-in.
