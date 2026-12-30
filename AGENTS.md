# Goooodstuff

A mobile-first React 19 + Vite proof of concept (POC) for finding and booking activities in Bangkok. It runs on Supabase, which a build and the dev server require (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`). The `goooodstuff_poc_v1` key will keep only a visitor's Saved Listings and the analytics consent (#385); a signed-in User's Saved Listings are in the account (`docs/adr/0023-saved-listings-in-the-account.md`). Every push to `main` deploys to the dev environment (a Cloudflare Worker). Production deploys only from a release tag.

## Project rules

These rules protect the app and the deploy. Follow them on every change.

1. **Pass the quality gate before you say a task is done.** See [Quality gate](#quality-gate).
2. **Treat `main` as dev.** Each push to `main` deploys to the dev environment (`.github/workflows/deploy-dev.yml`). Production deploys only from a release tag (#119). Work on a branch. Merge only after the quality gate passes.
3. **Never hard-code a root path.** Every deploy serves the app at `/`, but the base path stays configurable through `VITE_BASE_PATH`. Use router links for routes and `import.meta.env.BASE_URL` for assets. Keep `BrowserRouter basename={import.meta.env.BASE_URL}` in `src/App.tsx`.
4. **Do not break saved state.** The `localStorage` key is `goooodstuff_poc_v1` (`src/store/AppStoreContext.tsx`). Change its `savedSlugs` only through `src/store/savedDevice.ts`, which keeps the list in `goooodstuff_saved_move_v1` and copies it to `savedSlugs`. If the stored state shape changes, read old values safely (see `src/utils/payment.ts`) or change the key to `goooodstuff_poc_v2`.
5. **Use `shared/utils/navigation.ts` for back navigation.** Pass `createListingNavState(...)` when you open a listing, and read it with `getListingOrigin(...)`. Do not use `navigate(-1)` in the listing or booking flow, because it can loop between the listing and booking steps in the browser history.
6. **No secrets in the frontend; the app never takes payment.** Supabase is the backend (`docs/adr/0012-remove-the-local-preview-mode.md`). Guests pay the Host directly to the Host's Static PromptPay QR and upload a Transfer Slip, which Slip Check verifies on the Worker. Card payment is not offered; only old Bookings show it. Every `VITE_*` value is public in the bundle.
7. **Keep migrations backward-compatible.** A deploy applies migrations before the new frontend goes live, so the frontend that is live must keep working on the new schema.
8. **Keep environments isolated.** Dev and production use separate Workers, Supabase projects and GitHub environments (`docs/adr/0006-dev-on-merge-production-on-release-tag.md`). Never put a production value in the `dev` environment or at repo level. The one exception is the write-only PostHog project key `VITE_POSTHOG_KEY`, which is the same in both (`docs/adr/0010-one-posthog-project-for-all-environments.md`).

## Conventions

| Area        | Convention                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages       | One screen per file in `src/pages/`, named `XxxPage.tsx`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Shared UI   | Reusable parts go in `src/components/`. `MobileShell` wraps every screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| State       | App state lives in `AppStoreContext`, backed by Supabase. Server data uses TanStack Query (ADR 0014, keys in `src/lib/queryKeys.ts`). Pages do not call `localStorage` directly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Data        | Categories, preset cover photos, and date and policy helpers live in `shared/data/listings.ts`. Shared types live in `shared/types/index.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Forms       | TanStack Form for two or more fields or for field errors, else `useState`. See [Forms](#forms).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Styling     | Tailwind CSS v4 with the design tokens in `src/index.css` (`--brand`, `--ink`, `--muted`, `--font-display`, `--font-sans`, `--font-logo`). Use tokens, not raw hex values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Shared code | Code used by two or more of the app (`src/`), the Worker (`worker/`) and the service worker (`sw/`) goes in `shared/`, which mirrors the folder names of `src/`. All message files are there too. `shared/` never imports from `src/`, `worker/` or `sw/`, and `worker/` and `sw/` never import from `src/`; Oxlint checks this.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| UI text     | Message files in `shared/i18n/locales/en/` and `th/`, one namespace per screen area, with the Thai terms of `GLOSSARY.md`. Only `common` and `menu` are meant for the entry; `en/discover` is in it too, because Discover loads eagerly. For any other area, copy `profile`: add its type to `en/index.ts` and a hook like `src/i18n/useProfileTranslation.ts`, call that hook in its components, and load its lazy pages with `lazyPage`. A lazy component that is not a page, such as a sheet or a drawer, also uses `lazyPage` when it uses that namespace. Text that code outside the area shows, such as a store toast, goes in `common`. Dates and prices use `shared/utils/format.ts` with the language from `useLanguage()`; its words are in the `format.ts` message files (ADR 0020). |
| Icons       | `lucide-react` only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Comments    | No verbose comments. Write a comment only to explain why: a reason, constraint or workaround that the code cannot show. Keep it to one line. Do not write comments that repeat what the code does, commented-out code, or change history (git keeps it).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Layout      | Mobile-first. Check each screen at about 390 px wide.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Locale      | Bangkok context. Prices in THB. Thai phone number formats.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Commits     | Conventional Commits: `<type>(<optional-scope>): <description>`, first line at most 100 characters. Example: `feat(booking): add time slot picker`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Branches    | `<type>/<issue-number>-<kebab-case-description>`. Example: `feat/12-booking-time-slots`. Never commit on `main`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Types       | `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`, `assets`. The same list applies to commits and branches.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Docs        | When you add or change a route, update the routes table in `README.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Forms

Follow `HostStudioProfilePage` (`docs/adr/0013-tanstack-form-for-multi-field-forms.md`).

- Keep validators as pure functions in `src/utils/`. Pass their result to the form's `validators.onSubmit` through `toFormErrors`.
- Call `clearSubmitErrors(form)` before each `form.handleSubmit()`. An old error stays until that same field changes, and it blocks every submit.
- Keep `defaultValues` stable. Load late data once with `form.reset(values, { keepDefaultValues: true })`. New `defaultValues` on a later render replace the values of an untouched form. `form.reset()` with no values then goes back to the first defaults, not to the loaded data.
- When data can arrive while someone types, fill each field on its own: skip it when `form.getFieldMeta(name)?.isDirty`, else `form.setFieldValue(name, value, { dontUpdateMeta: true })`. Do not check `isTouched`, because a submit sets it on every field.
- A `form.Field` drops its error when it unmounts. Hide a section that can show an error; do not unmount it.
- A `mode="array"` field does not re-render after `form.reset(values)`, so its rows can stay stale. Use a plain field for a `string[]` or object list.
- `form.reset` sets `isSubmitting` to false. A form that can reset during a save also keeps its own in-flight flag in state. Disable the buttons on either flag: the form's flag covers a double click, and your own flag covers the reset.

## Quality gate

A change is done only when all of these pass.

### Automated checks

Run these commands. Each must exit with code 0.

```bash
bun run lint            # Oxlint, including the React hooks rules
bun run format:check    # Oxfmt; run `bun run format` to fix
bun run test            # unit tests in tests/unit/ (Vitest)
bun run build           # type check (strict, no unused locals or parameters) + build
bun run check:secrets   # after build: no secret in dist/ or VITE_* values
bun audit --audit-level=high  # no high or critical dependency advisories
```

`bun run test` runs only the unit tests, and they need no Supabase settings. A build or dev server stops with a message when `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is missing: run `supabase start` and fill `.env.local`. The `Quality gate` build falls back to the public dev values when the repo variables are not available (fork pull requests). The integration tests in `tests/integration/` need a Supabase. To run them locally, run `supabase start`, copy `API_URL`, `ANON_KEY` and `SERVICE_ROLE_KEY` from `supabase status -o env` into `.env.local` as `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, then run `bun run test:integration`. The `Quality gate` workflow (`.github/workflows/quality-gate.yml`) runs the linter, the format check, the unit tests and the build on every pull request to `main`. The `Migrations` workflow (`.github/workflows/migrations.yml`) runs in parallel with it: it starts a local Supabase on a fresh runner, which applies every migration from scratch, runs `supabase db lint --level error`, checks that `src/lib/database.types.ts` matches the migrations, then runs the integration tests against that local database. After a migration, run `bun run gen:types` with a local Supabase running and commit the result; use the CLI version pinned in `.github/actions/setup-supabase-cli/action.yml`, since other versions generate different output. On a pull request it runs only when `supabase/`, `src/services/`, `shared/services/`, `tests/integration/`, `vitest.integration.config.ts`, `src/lib/database.types.ts` or the workflow changes. Otherwise GitHub skips the whole workflow and bills no minutes. A deploy calls both workflows in parallel and deploys only after both pass. A pull request that changes only `**/*.md`, `docs/**`, `.claude/**` or `.github/ISSUE_TEMPLATE/**` skips E2E but still runs the gate, and a push to `main` with only those changes skips the dev deploy. The `main` ruleset requires the `build`, `e2e` and `description` checks. A workflow skipped by its paths leaves a required check pending and blocks the merge, so do not require Migrations. `E2E` always starts and skips only its `e2e` job, which counts as passed. To run the same check locally: `supabase start`, then `supabase db reset` and `supabase db lint --level error --fail-on error`.

`bun run test:e2e` runs the Playwright suite in `tests/e2e/` at 390 x 844 on the Vite dev server. It needs a local Supabase: use the `.env.local` steps above, plus `bunx playwright install chromium` once. The `E2E` workflow (`.github/workflows/e2e.yml`) starts on every pull request to `main` and skips the tests when the pull request is docs-only. It builds the app, serves it through `wrangler dev` (`E2E_TARGET=worker`, secrets in a generated `.dev.vars` that holds only local keys), retries a failed test once and runs 2 workers in one job. Spec files then run at the same time on one database, so give a published Listing an image that loads. Playwright blocks service workers in every test except `tests/e2e/pwa.spec.ts`, which needs the built app (`E2E_TARGET=worker`). A failing run uploads the Playwright report and traces as an artifact kept 7 days. The dev and production deploys call it in parallel with the gate and migrations and deploy only after all pass. A dev deploy from a push skips it when a pull request already passed it on the same Git tree (`scripts/find-passed-e2e.ts`); a manual dev deploy and a production deploy always run it.

### Git hooks

`bun install` sets `core.hooksPath` to `.githooks/`, which turns on two hooks:

- **`pre-commit`** rejects commits on `main` and on branches that do not match `<type>/<kebab-case-description>`.
- **`commit-msg`** rejects messages that do not follow Conventional Commits. Messages that start with `Merge`, `Revert "`, `fixup!` or `squash!` are allowed.

If the hooks do not run, run `bun run prepare`. Do not bypass them with `--no-verify`.

### Manual checks

Run `bun run dev` and check the changed screens:

- [ ] The screen works at about 390 px wide, with no horizontal scroll.
- [ ] The browser console shows no errors or React warnings.
- [ ] The back button returns to the correct origin screen, with no loop between activity and booking steps.
- [ ] Data saved before the change (bookings, saved activities, profile) still loads after a page reload.
- [ ] New UI uses the design tokens and `lucide-react` icons.

## Workflow

1. Every change starts from an issue, and every issue has one milestone whose title starts with `Business:` or `Technical:`. See **Milestones** in `docs/agents/issue-tracker.md`. Agents pick up only issues labelled `ready-for-agent`. An issue becomes `ready-for-agent` or `ready-for-human` only after a grill-with-docs session and an Agent Brief comment. The `Triage gate` workflow removes the label from an issue without a complete brief or a milestone. See **Grill with docs before ready** in `docs/agents/triage-labels.md`.
2. Claim the issue as your first write, before you branch or change a file: assign yourself and set its board Status to `In progress`. The commands are in **Claim an issue** in `docs/agents/issue-tracker.md`. If the claim fails, stop and tell the human.
3. Read the issue, `AGENTS.md`, `GLOSSARY.md` (if it exists), and the ADRs in `docs/adr/` for the area you change.
4. Name the branch `<type>/<issue-number>-<description>`, for example `feat/12-booking-time-slots`.
5. Build the change, then pass the [quality gate](#quality-gate).
6. Open the pull request with a linked issue (`Closes #<n>` or `Refs #<n>`). Read `docs/agents/pull-requests.md` first: it covers issue links, the PR template, evidence and the pre-merge checklist.
   - Copy `.github/pull_request_template.md`, fill in every section, and pass the file with `gh pr create --body-file`. `gh` does not load the template when you pass `--body`, so never write a body from scratch.
   - Merge only after the `build`, `e2e` and `description` checks pass on the latest commit. A docs-only pull request shows `e2e` as skipped.

### When to write an ADR

Write an architecture decision record (ADR) in `docs/adr/` only when all three of these are true. These are the same criteria that `docs/agents/domain.md` and the `domain-modeling` skill use.

1. **Hard to reverse:** changing the decision later costs real effort.
2. **Surprising without context:** a future reader would ask "why did they do it this way?"
3. **A real trade-off:** there were real alternatives, and one was chosen for specific reasons.

Examples for this project: the Supabase backend (`docs/adr/0002-supabase-backend-with-vite-spa.md`), replacing Supabase or `localStorage` as a data store, or changing the hosting target. Most new libraries do not need an ADR.

Name the file `docs/adr/NNNN-slug.md`, numbered in sequence, for example `docs/adr/0004-replace-seat-hold-rule.md`. One paragraph is enough: the context, the decision and the reason.

If your change contradicts an existing ADR, say so in the pull request, and write a new ADR that replaces it.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for The-Alpaca-Factory/goooodstuff, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default labels. See `docs/agents/triage-labels.md`.

### Multi-agent roles

For milestone work with several agents, use two roles: a worker (fast, lower-cost model) builds each issue, and a reviewer (strongest model) checks each pull request. See `docs/agents/worker.md` and `docs/agents/reviewer.md`. Claude Code wrappers live in `.claude/agents/`.

### Weekly retro

See `docs/agents/retro.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
