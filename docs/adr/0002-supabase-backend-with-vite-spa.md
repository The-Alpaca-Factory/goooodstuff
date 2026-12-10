# Supabase Backend with Existing React/Vite SPA

For the production MVP, Goooodstuff keeps the validated React 19 + Vite + TypeScript frontend SPA and adds Supabase (Postgres with Row-Level Security, Auth, Storage, and Edge Functions) as the backend. This avoids a full framework rewrite while providing relational capacity locking, multi-user auth, private storage buckets for transfer slips and PromptPay QRs, and strict Guest/Host data isolation. One product gives the database, auth, file storage and server code under one set of RLS (row-level security) policies, so the booking rules (`SELECT ... FOR UPDATE` on the Session, `CHECK (capacity >= booked_seats)`) and the access rules live in one place: the SQL migrations in `supabase/migrations/`.

## Considered Options

- **Next.js App Router + Postgres/Prisma on Vercel**: Provides server-side rendering and dynamic OpenGraph share previews out of the box, but requires porting the existing Vite router and SPA pages before shipping MVP.
- **Firebase (Firestore + Auth + Storage)**: Fast to prototype, but lacks relational constraints and atomic SQL seat-capacity transactions needed for session booking.
- **Firebase Data Connect (Postgres on Cloud SQL) + Firebase Auth + Cloud Storage**: Gives Postgres, and Google Cloud has a Bangkok region (opened January 2026) that can keep data in Thailand. Not chosen because access rules move to Firebase-specific `@auth` directives and Security Rules, the data layer uses a generated SDK, and we have not confirmed that Data Connect and Cloud SQL run in the Bangkok region. Cloud SQL starts at about USD 9.37 a month after a 3-month trial.
- **Neon (serverless Postgres) + Neon Auth + an API on Cloudflare Workers + R2**: Plain Postgres with low lock-in, a database branch for each preview, and Neon Auth (managed Better Auth) free up to 60,000 monthly active users. Not chosen because Neon has no file storage and no server functions, so we must build and run an API layer, storage access checks and the email functions ourselves.
- **Cloudflare D1 + R2 + Workers**: One vendor with the frontend host (ADR 0005). Not chosen because D1 is SQLite (no row locks, no RLS, maximum 10 GB per database) and Cloudflare has no auth product for end users, so the seat-locking design, every access rule and auth must be rebuilt in Worker code.

## Region and PDPA

The Supabase project runs in Singapore (`ap-southeast-1`), the nearest Supabase region to Bangkok. Supabase has no region in Thailand. So guest names, emails, Thai phone numbers, LINE IDs and transfer slips leave Thailand. The PDPA (Thailand Personal Data Protection Act) allows this only under its cross-border transfer rules, for example adequate protection at the destination, a contract with the processor, or the data subject's consent. #27 covers the PDPA review, the privacy policy and the processor agreement with Supabase.

## Cost and backups

| Plan | Price                                                                            | Fit                                                                                               |
| ---- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Free | THB 0                                                                            | Development and previews only. Projects pause after 7 days with no use, and there are no backups. |
| Pro  | From USD 25 (about THB 825) a month for one project, including USD 10 of compute | Production. No pausing, and daily backups kept for 7 days.                                        |

THB amounts use about 33 THB per USD. Prices were checked on 2026-12-07 at https://supabase.com/pricing. Production must be on Pro before launch. Previews use a separate staging project on the free plan (ADR 0005). #29 covers the restore runbook and any backup beyond 7 days.

## Exit plan

The schema, the SQL functions, the triggers and most RLS policies are plain Postgres. They can move to any Postgres host with `pg_dump`. Three parts are tied to Supabase and need work to move: RLS policies that call `auth.uid()` (Supabase Auth users), the Storage buckets and their policies, and the Edge Functions (Deno). The frontend calls Supabase through `supabase-js` in `src/services/`, so a move also changes those service files.

## Data saved before the backend

When Supabase is configured, the app reads bookings, listings and profiles from Supabase. Data saved in `localStorage` (`goooodstuff_poc_v1`) is not moved to Supabase. `localStorage` stays only for the demo mode that runs with no Supabase config.

## Consequences

- Security boundaries between Guests, Hosts, and Admins must be enforced strictly via Postgres Row-Level Security (RLS) policies and SQL RPCs/Edge Functions (never trusted from client code).
- Dynamic OpenGraph previews for shared Listing URLs (e.g. on LINE/Instagram) will require a lightweight Edge/Worker meta-tag proxy later if needed.
- Production needs the Supabase Pro plan before launch.
- Review this decision again if the PDPA review (#27) finds that personal data must stay in Thailand. Then compare Firebase Data Connect in the Google Cloud Bangkok region and AWS in its Thailand region (`ap-southeast-7`), and write a new ADR that replaces this one.
