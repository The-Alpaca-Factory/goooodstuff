# Pull requests

Read this before you open a pull request. `AGENTS.md` keeps the rules; this file has the details.

## Link an issue in every pull request

Every pull request links at least one issue in its description:

- `Closes #<issue-number>` when the pull request finishes the issue. GitHub then closes the issue on merge.
- `Refs #<issue-number>` when the pull request is only part of the work.

If no issue exists for the work, create one before you open the pull request. Use the Feature or Bug issue form (`.github/ISSUE_TEMPLATE/`), and give it acceptance criteria. Then link it.

The pull request takes the milestone of the linked issue. The `PR description` workflow copies it, so give the issue a milestone first (see **Milestones** in `docs/agents/issue-tracker.md`).

This rule applies to agents and to people. The `PR description` workflow (`.github/workflows/pr-description.yml`) fails a pull request whose description has no issue reference.

## Before merge to `main`

Every pull request uses `.github/pull_request_template.md`. Give evidence for each change that a reviewer can check without running the code: a screenshot at about 390 px wide for UI changes, the steps and result for logic changes, and the command output or CI run link for build and config changes. The same workflow also fails when a change has no evidence, when "How to test" has no steps, or when a box is not ticked. Tick a box only after you have done what it says.

- [ ] The `Quality gate` check passes, and the latest `PR description` run passed.
- [ ] The branch name and commit messages follow the conventions (the git hooks check both).
- [ ] `README.md` is up to date if routes or setup changed.
- [ ] `git status` shows no stray files (`dist/`, `.env*`, screenshots).
