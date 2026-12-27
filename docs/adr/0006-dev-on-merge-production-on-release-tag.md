# Dev on Merge, Production on Release Tag

This replaces the Environments section of ADR 0005, where every push to `main` deployed to production and pull request previews were the only staging. Every merge to `main` now deploys to an isolated **dev** environment, and production deploys only when a person runs the `Deploy production` workflow with a `v*` release tag on `main` and a required reviewer approves it. We chose this because the team wants to see merged work running against a real Supabase project before users get it, and because a release tag gives each production deploy a name, release notes and a clear rollback target. The alternatives were to keep deploying `main` to production (fast, but every merge reaches users) or to add a long-lived `staging` branch (another branch to keep in sync, with merges that drift). The cost is that a merged change does not reach users until someone cuts a release.

## Environments

| Environment       | Trigger                                                       | Worker                                            | Supabase project   | GitHub environment |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------- | ------------------ | ------------------ |
| Dev               | Push to `main`, after the `Quality gate`                      | `goooodstuff-dev`                                 | `goooodstuff-dev`  | `dev`              |
| Preview (#63)     | Each pull request                                             | `goooodstuff-dev`, Worker Preview `pr-<n>` (#258) | `goooodstuff-dev`  | `dev`              |
| Production (#119) | `workflow_dispatch` with a `v*` tag on `main`, after approval | `goooodstuff`                                     | `goooodstuff-prod` | `production`       |

## Isolation

- **Workers**: separate Workers give each environment its own origin, so its own `localStorage` and cookies. `wrangler.jsonc` names the top-level Worker `goooodstuff-dev`, so a deploy without `--env` cannot reach production.
- **Supabase**: separate projects. Dev and previews never point at the production project. Each has its own Google OAuth client and Auth redirect URLs.
- **Secrets**: secrets and variables live only in GitHub environments. A deploy job reads them through `environment: dev` or `environment: production`, and `production` accepts only `v*` tags and needs a reviewer. Repo-level values may hold dev values only, for the GitHub Pages build until #64 removes it.
- **Migration credentials**: migrations run with `supabase db push --remote="$SUPABASE_DB_URL"`, using that project's own database password, not the account-wide `SUPABASE_ACCESS_TOKEN`.
- **Cloudflare tokens**: one API token per environment, so revoking one does not stop the other. Both tokens can still edit every Worker in the account, because Cloudflare cannot scope a token to one Worker. Separate Cloudflare accounts would close that gap, at the cost of a second account to run.
- **Build guard**: `scripts/check-deploy-env.ts` fails the deploy before migrations if `VITE_SUPABASE_URL`, the anon key or `SUPABASE_DB_URL` points at a project other than `SUPABASE_PROJECT_REF`.

## Deploy order and rollback

Each deploy applies migrations, then builds and deploys the frontend. For a short time the new schema runs under the old frontend, so migrations must stay backward-compatible (`AGENTS.md` rule 7).

- **Fast rollback**: `wrangler rollback --env <dev|production>`. It cannot go back past the deploy that added the `TaskRunner` Durable Object class (ADR 0024). Fix an older problem with a revert commit that keeps the class.
- **Durable rollback**: for production, run `Deploy production` with the previous tag.
- **Migrations**: never roll back automatically. Fix a bad migration with a new forward migration.
