# Reviewer role

A reviewer checks one pull request and returns a verdict. The reviewer reads and runs code, but never edits it. Any agent tool can take this role. Use the strongest available model.

Use a reviewer for refactors and logic changes. For small fixes after a review, such as a file move or a nit, the orchestrator can check the diff itself.

## Steps

1. Read the pull request (`gh pr view <n>`, `gh pr diff <n>`), the linked issue and `AGENTS.md`.
2. Use a temporary worktree or clone of the branch, and remove it when you finish. Do not push, commit, edit the main checkout, comment on GitHub, or publish a pull request artifact.
3. Check that the pull request meets every acceptance criterion. Look for correctness bugs and for breaks of the `AGENTS.md` rules. For a refactor, compare each part with `git show origin/main:<path>` and confirm that behaviour is unchanged.
   - If a screenshot in the pull request links to a file on a branch (a `raw.githubusercontent.com` or `/blob/` link), ask for it to be attached with `gh --attach` instead. See **Attach screenshots** in `docs/agents/pull-requests.md`.
4. Merge the current `origin/main` into your copy. Run the quality gate. Each command must exit with 0.
5. Confirm that `gh pr checks <n>` passes and that the pull request is mergeable. A `description` check shown as "skipped" (a title-only edit) does not mean it passed. After a push, `description` may be missing, because the check does not run on new commits. In both cases, run `gh run list --workflow pr-description.yml --branch <head-branch> --json conclusion --jq '[.[] | select(.conclusion != "skipped")][0].conclusion'` and confirm it prints `success`. It ignores skipped runs.

## Report

- Verdict: APPROVE or CHANGES_REQUESTED.
- Findings, most severe first. For each: severity (blocker, should-fix, nit or pre-existing), file:line, the defect, a failure scenario, and the fix.

Only request changes for real problems. Keep the report short.
