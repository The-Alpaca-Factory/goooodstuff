# Cloudflare Workers Static Assets for Production Hosting

Goooodstuff moves its production frontend from GitHub Pages to Cloudflare Workers with static assets, served at root `/` on a custom domain. GitHub Actions deploys it with Wrangler after the `Quality gate` passes. GitHub Pages has no SPA (single-page application) rewrites, no preview deployments, no custom headers and no environments, and GitHub's terms say Pages is not for a commercial product. ADR 0002 already puts all server code in Supabase (Postgres, Auth, Storage, Edge Functions in Singapore, `ap-southeast-1`), so the host only serves a static Vite build. Cloudflare serves static asset requests free and with no request limit, has a data center in Bangkok (BKK), allows commercial use on the free plan, and already reads the `public/_headers` and `public/_redirects` files that are in the repo. We choose Workers over Cloudflare Pages because Cloudflare now recommends Workers with static assets for new projects and adds new features there. Both products read the same `_headers` and `_redirects` files.

## Considered Options

| Criterion                        | Cloudflare Workers (static assets)                                                                | Vercel                                                                        | Netlify                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| SPA routing                      | `not_found_handling = "single-page-application"`, or `_redirects`                                 | `rewrites` in `vercel.json`                                                   | `_redirects`                                                                               |
| Preview per pull request         | Preview URLs from `wrangler versions upload --preview-alias pr-<n>`                               | Built in                                                                      | Built in, deploy previews use no credits                                                   |
| Custom domain and HTTPS          | Yes, free                                                                                         | Yes                                                                           | Yes                                                                                        |
| Security headers and redirects   | `_headers`, `_redirects` (already in `public/`)                                                   | `vercel.json` (already in repo)                                               | `_headers`, `_redirects`                                                                   |
| Variables per environment        | Wrangler environments, GitHub environment secrets                                                 | Built in (preview, production)                                                | Built in (deploy contexts)                                                                 |
| Bangkok latency                  | Data center in Bangkok (BKK)                                                                      | No confirmed Bangkok location. Nearest compute region is Singapore (`sin1`)   | Not checked                                                                                |
| Server code next to the frontend | Workers, if needed later                                                                          | Functions                                                                     | Functions                                                                                  |
| Fit with the backend             | Neutral. Supabase is the backend (ADR 0002)                                                       | Neutral                                                                       | Neutral                                                                                    |
| Rollback                         | `wrangler rollback` to an earlier version                                                         | One click in dashboard                                                        | One click in dashboard                                                                     |
| Image optimisation (#18)         | Cloudflare Images is paid. #18 converts images at build time                                      | Built in, usage-billed                                                        | Paid add-on                                                                                |
| Commercial use on the free plan  | Allowed                                                                                           | Not allowed. Hobby is personal, non-commercial                                | No limit on commercial use found. 300 credits a month, hard limit                          |
| Cost on the free plan            | THB 0                                                                                             | Not usable (see above)                                                        | THB 0, but each production deploy costs 15 credits, so about 20 production deploys a month |
| Cost at 10x traffic              | THB 0 for static requests. Workers Paid (USD 5, about THB 165 a month) only if we add Worker code | Pro: USD 20 per seat a month, about THB 660 per seat, plus usage              | Personal USD 9 (about THB 300) or Pro USD 20 per member (about THB 660), plus credit packs |
| Team access and GitHub Actions   | Deploy from Actions with an API token. Dashboard members free                                     | Git integration deploys outside Actions. Each dashboard member is a paid seat | Git integration or CLI                                                                     |
| Vendor lock-in                   | Low. `_headers` and `_redirects` are a common format                                              | Low to medium (`vercel.json`)                                                 | Low                                                                                        |

THB amounts use about 33 THB per USD. Check the rate and the vendor price pages again when the pull request is approved.

- **Vercel**: Good developer experience and the repo already has `vercel.json`. Rejected because the free Hobby plan does not allow commercial use, so production needs Pro at USD 20 per seat a month. Vercel's Git integration also deploys outside GitHub Actions, so a deploy does not wait for the `Quality gate` without extra setup.
- **Netlify**: Rejected because its credit-based free plan charges 15 credits for each production deploy. Every push to `main` deploys, so 300 credits a month allows only about 20 merges.
- **Cloudflare Pages**: The same network and file formats as the chosen option. Rejected only because Cloudflare now builds new features on Workers with static assets and recommends it for new projects.
- **AWS (S3 and CloudFront, or Amplify)**: Not compared in detail. The backend is Supabase, not AWS, so AWS gives no fit advantage and needs more setup.

## Environments

> Replaced by `docs/adr/0006-dev-on-merge-production-on-release-tag.md`: a push to `main` now deploys to dev, and production deploys only from a release tag.

| Environment | Trigger                                                      | URL                                        | Supabase project   |
| ----------- | ------------------------------------------------------------ | ------------------------------------------ | ------------------ |
| Preview     | Each pull request to `main`, after the `Quality gate` passes | `pr-<n>-goooodstuff.<account>.workers.dev` | Staging project    |
| Production  | Push to `main`, after the `Quality gate` passes              | Custom domain at root `/`                  | Production project |

Previews are the staging environment, so there is no separate `staging` branch. Previews use a separate Supabase project so a reviewer never writes test bookings into production data. The pull request comment with the preview URL is evidence that the `PR description` check accepts for UI changes.

## Consequences

- `VITE_BASE_PATH=/goooodstuff/`, `public/404.html` and project rule 3's GitHub Pages reason go away after the move. Keep `import.meta.env.BASE_URL` in code, because it costs nothing and keeps the base path configurable.
- `vercel.json` is removed, so the repo has one source for headers and redirects.
- The old URL `https://the-alpaca-factory.github.io/goooodstuff/` cannot send an HTTP redirect. GitHub Pages serves a single page that redirects with JavaScript to the custom domain, then the Pages site is turned off after a transition period.
- CSP (Content Security Policy), HSTS and `Permissions-Policy` headers go in `public/_headers` under #26.
- The team needs a Cloudflare account owned by the organisation, an API token in GitHub secrets, and a custom domain. Buying the domain is a human task.
