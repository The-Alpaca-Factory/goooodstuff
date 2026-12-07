# Goooodstuff — Thailand Local Discovery & Booking MVP

> **Go Out. Find Out.** — A mobile-first web platform for discovering, booking, and hosting independent local gatherings across Bangkok and Thailand.

## Overview

Goooodstuff connects **Guests** with verified independent **Hosts** and **Studios** running workshops, supper clubs, rooftop sessions, heritage walks, and outdoor outings across Thailand. The Production MVP runs on **React 19 + TypeScript + Vite + Supabase** (Auth, Postgres with Row-Level Security, Storage, and Edge Functions) with direct **Static PromptPay QR** + **Transfer Slip** verification and atomic **Seat Hold** guarantees.

## Tech Stack

- **Package manager**: Bun (Bun installs packages and runs scripts; `tsc` and `vite` still run on Node.js)
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`Instrument Serif`, `DM Sans`, `Caveat`)
- **Routing**: `react-router-dom` v7 (canonical `/listings/:slug` routes + legacy `/activity/:slug` redirects)
- **Backend**: Supabase Postgres + Auth (Email OTP / Magic Link / Password + Google OAuth) + Storage (`listing-assets`, `promptpay-qrs`, `transfer-slips`) + Edge Functions (`notify-host-verification`, `notify-booking-lifecycle`)
- **Transactional Email**: Resend REST API (with automatic dry-run fallback when `RESEND_API_KEY` is unset)
- **Testing**: Vitest unit tests (`bun run test`) + Vitest SQL/RLS integration suite (`bun run test:integration`) + Playwright multi-role E2E suite (`bun run test:e2e`)

## Quickstart (Local Development)

Prerequisites: [Bun](https://bun.sh) (the version in the `packageManager` field of `package.json`) and Node.js 22 or later. The Node.js version is set in `.nvmrc`, so `nvm use` selects it.

```bash
bun install
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (plus SUPABASE_SERVICE_ROLE_KEY for tests/seeding)
bun run dev
```

Lint the code (ESLint with the React hooks rules):

```bash
bun run lint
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

# Full multi-role Playwright browser E2E suite (Admin + Host + Guest)
bun run test:e2e
```

## Production MVP Setup & Deployment

### 1. Supabase Database Migrations & Storage Buckets

Link your Supabase project and push all migrations (`202612060001` through `202612060008`), which provision tables, RLS policies, atomic RPCs, and the three Storage buckets (`listing-assets`, `promptpay-qrs`, and private `transfer-slips`):

```bash
supabase link --project-ref <YOUR_PROJECT_REF>
supabase db push
```

Optionally seed sample Bangkok Studios, Listings, and Sessions into a non-production environment:

```bash
bun run seed:dev
```

### 2. Supabase Edge Functions & Email Secrets

Deploy both transactional notification Edge Functions (internal JWT + RLS authorization is enforced inside `notify-booking-lifecycle`, and both functions fall back to dry-run logging when `RESEND_API_KEY` is unset):

```bash
supabase functions deploy notify-host-verification --no-verify-jwt
supabase functions deploy notify-booking-lifecycle --no-verify-jwt
```

Configure production email secrets in Supabase:

```bash
supabase secrets set RESEND_API_KEY="re_your_api_key"
supabase secrets set RESEND_FROM_EMAIL="Goooodstuff <hello@goooodstuff.th>"
supabase secrets set EMAIL_FROM="Goooodstuff <hello@goooodstuff.th>"
supabase secrets set ADMIN_NOTIFICATION_EMAIL="admin@goooodstuff.th"
```

### 3. Promote a Platform Admin User (for `/admin` Host Verification)

Every new **User** starts with `is_admin = false` (guarded by RLS). After your admin user signs up once, promote them directly in the Supabase SQL Editor:

```sql
update public.profiles
set is_admin = true
where email = 'founder@goooodstuff.th';
```

### 4. Root `/` Production Hosting (Cloudflare Workers with Static Assets or Vercel)

The app builds for root `/` by default (`VITE_BASE_PATH` omitted) with native SPA fallback routing (`notFoundHandling: "single-page-application"`), production observability (Workers Logs + Traces), and security headers (`public/_headers`) preconfigured:

| Provider | Config Files | Build / Deploy Command | Output |
| --- | --- | --- | --- |
| **Cloudflare Workers (Static Assets)** | `cloudflare.config.ts`, `public/_headers` | `bun run build` / `bun run deploy` (`cf deploy --prebuilt`) | `.cloudflare/output/v1` |
| **Vercel** | `vercel.json` | `bun run build` | `dist` |

#### Deploy via Cloudflare CLI (`cf`)

`cf` runs on Node.js (`>=22`, matching `.nvmrc`). Because the root `package.json` declares a `tools/eslint-config` workspace, build with Vite (`@cloudflare/vite-plugin`) into `.cloudflare/output/v1` and deploy with `--prebuilt` (wrapped in `bun run deploy`).

Authenticate once and deploy:

```bash
cf auth login && bun run deploy
```

Validate or preview locally without authenticating:

```bash
bun run build                               # type-checks and builds Worker + Static Assets into .cloudflare/output/v1
cf deploy --prebuilt --dry-run              # verifies bundle & asset manifest without uploading
bun run dev                                 # local Cloudflare Workers + Vite dev server
bun run preview                             # preview the built Workers Static Assets locally
```

#### Deploy via Cloudflare Workers Builds (Git Connect)

1. In the Cloudflare Dashboard, open **Workers & Pages -> Create -> Import a repository** and connect this GitHub repository.
2. Set **Build command** to `bun run build` and **Deploy command** to `npx cf deploy --prebuilt`.
3. Add the frontend **Build Environment Variables** below (never expose `SUPABASE_SERVICE_ROLE_KEY` to the frontend).

#### Frontend Environment Variables

Set these **Environment Variables** in your hosting provider (or `.env.local` for local `cf deploy` builds) — never expose `SUPABASE_SERVICE_ROLE_KEY` to the frontend:

- `VITE_SUPABASE_URL` — Your Supabase project URL (`https://<ref>.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Your Supabase public anon key
- `VITE_ADMIN_NOTIFICATION_EMAIL` *(optional)* — Admin inbox for new Host Verification notifications

> **GitHub Pages preview**: `.github/workflows/deploy-pages.yml` continues to support subdirectory preview builds (`VITE_BASE_PATH=/goooodstuff/`) into `dist/` and automatically passes optional repository `vars`/`secrets` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) when configured.

## Routes

| Route | Screen |
| --- | --- |
| `/` | Welcome screen with brand mascot, Sign Up / Log In CTAs, and Continue as guest bypass to Discover |
| `/onboarding` | 2-step Sign Up entry (name & email first, then role chooser branching into Guest or Host onboarding) |
| `/onboarding/explore` | Guest onboarding (interests and favorite Bangkok neighborhoods, or name & email first if visited directly) |
| `/onboarding/host` | Host onboarding & **Studio** application for **Host Verification** |
| `/login` | Sign in with Email OTP / Magic Link / Password or Google OAuth |
| `/discover` | Public **Discover** map of Bangkok with activity pins and a draggable results panel (search, category chips, date strip, filters, `For You` personalization) |
| `/listings/:slug` | **Listing** detail with photo gallery, metrics, *About* sheet, and verified **Reviews** (`/activity/:slug` redirects here) |
| `/listings/:slug/book` | Step 1 — Live **Session** date/time and seat count selector |
| `/listings/:slug/review` | Step 2 — Seat breakdown, total, **Cancellation Policy**, and Thai Phone/LINE contact |
| `/listings/:slug/pay` | Step 3 — Free `฿0` instant confirmation or paid **Static PromptPay QR** + **Transfer Slip** upload with **Seat Hold** |
| `/booking/:id/ticket` | Pending Host Verification status screen -> unlocked notched e-**Ticket** (`GS-XXXXX` + QR) once confirmed |
| `/bookings` | My Bookings (`Upcoming`, `Completed`, `Cancelled`) with >24h self-cancel and refund tracking |
| `/profile` | User profile, interests, favorite neighborhoods, saved Listings, and Sign Out |
| `/host` | **Host Studio** dashboard with verification status banner and published/paused **Listings** |
| `/host/new` | Create a **Listing** with cover photos, map pin, pricing, **Cancellation Policy**, **Static PromptPay QR**, and **Sessions** |
| `/host/:slug/edit` | Edit an existing **Listing**, schedule, or PromptPay QR |
| `/host/:slug/guests` | **Host** Guest List — inspect signed **Transfer Slips**, Approve/Reject, Check-In, add **Walk-in Guests**, cancel **Session**, **Mark Refunded**, and export CSV |
| `/admin` | Platform Admin **Host Verification** queue (approve or reject pending **Studios**) |

## Contributing

Read [`AGENTS.md`](AGENTS.md) before you change anything. It applies to people and AI agents, and covers:

- The quality gate: the checks that must pass before a change is done.
- The workflow from issue to pull request, branch names (`<type>/<issue-number>-<description>`) and Conventional Commits messages.
- The git hooks in `.githooks/`. `bun install` turns them on. If they do not run, run `bun run prepare`.
- The pull request template and the evidence that each change needs.

`main` deploys on every push, so work on a branch and open a pull request.
