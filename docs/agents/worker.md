# Worker role

A worker implements one GitHub issue, or one named part of it, and opens a pull request. An orchestrator gives the task, and a separate reviewer checks the pull request. Any agent tool can take this role. Use a fast, lower-cost model.

## Steps

1. Claim the issue: assign yourself and set its Status to `In progress` (**Claim an issue** in `docs/agents/issue-tracker.md`). If the claim fails, stop and report.
2. Read the issue (`gh issue view <n> --comments`), `AGENTS.md` and `GLOSSARY.md`, and follow them.
3. Work in your own git worktree or clone, never in a checkout that another agent uses. Run `bun install`. Branch from `origin/main` with the name `<type>/<issue>-<kebab-description>`.
4. Change only the files your task names, plus new files. Before you create a file, check that its name does not exist on `origin/main`.
5. Run the quality gate in `AGENTS.md`. Check the exit code of each command. Printed output alone is not enough.
6. UI changes only:
   - Run the dev server on a port that no other agent uses.
   - Without a `.env`, the app runs in localStorage mode. Seed `localStorage.goooodstuff_poc_v1` (see `src/store/persistedState.ts`).
   - Check at a 390x844 mobile viewport. Use device emulation, because many desktop browser windows cannot shrink below 500 px.
   - Confirm: no horizontal scroll, no console errors, back navigation works, and saved data loads after a reload.
   - Skip this step when the change touches no UI.
7. Never seed, migrate or write to a real database. Never bypass the git hooks. Never push to `main`, and never merge.
8. Write the pull request body in your own temporary folder, outside the repo. Never use a file that other agents share.
   - Use `.github/pull_request_template.md`.
   - Attach screenshots with `gh --attach`, never on a branch. See **Attach screenshots** in `docs/agents/pull-requests.md`.
   - For more than 4 screenshots or more than about 30 lines of output, also publish a `ui-walkthrough` or `test-output` pull request artifact. If the `gh-pr-artifact` extension is missing, stop and ask the orchestrator. See **Publish long evidence as a pull request artifact** in `docs/agents/pull-requests.md`.
   - Start the body with `Closes #<n>`, or with `Refs #<n>` for a partial change.
   - Tick a box only for what you did.
   - Write plain Global English: short sentences, no idioms, no em-dashes.
9. Confirm that `gh pr checks <pr>` passes. After a push, `description` may be missing from it, because the `PR description` check does not run on new commits. Then run `gh run list --workflow pr-description.yml --branch <head-branch> --json conclusion --jq '[.[] | select(.conclusion != "skipped")][0].conclusion'`. It ignores skipped runs (title-only edits). Check that it prints `success`.

## Report

Give the pull request URL, the check results, and anything you did not do or are unsure about. Keep it short. The orchestrator reads every report.
