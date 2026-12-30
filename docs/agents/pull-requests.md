# Pull requests

Read this before you open a pull request. `AGENTS.md` keeps the rules; this file has the details.

## Link an issue in every pull request

Every pull request links at least one issue in its description:

- `Closes #<issue-number>` when the pull request finishes the issue. GitHub then closes the issue on merge.
- `Refs #<issue-number>` when the pull request is only part of the work.

If no issue exists for the work, create one before you open the pull request. Use the Feature or Bug issue form (`.github/ISSUE_TEMPLATE/`), and give it acceptance criteria. Then link it.

The pull request takes the milestone of the linked issue. The `PR description` workflow copies it, so give the issue a milestone first (see **Milestones** in `docs/agents/issue-tracker.md`).

This rule applies to agents and to people. The `PR description` workflow (`.github/workflows/pr-description.yml`) fails a pull request whose description has no issue reference.

In Antigravity, a hook (`.agents/hooks.json`) runs the same checks before `gh pr create` and blocks the command until the body passes. Write the body to a file first, then pass its literal absolute path with `--body-file`. In the desktop app, the hook runs only after you trust the repo folder.

## Name the cause of a fix

A `fix` pull request has one of these lines under its issue link:

- `Caused by: #<number>` when you know which pull request introduced the bug. `git log -S '<code>' -- <file>` or `git blame` usually finds it.
- `Caused by: unknown` when a short search does not find it, or when the bug has no single source.

The weekly retro (`docs/agents/retro.md`) counts these lines to find where checks are missing. They do not blame the author, and no check requires them.

## Before merge to `main`

Every pull request uses `.github/pull_request_template.md`. Give evidence for each change that a reviewer can check without running the code: a screenshot at about 390 px wide for UI changes, the steps and result for logic changes, and the command output or CI run link for build and config changes. The same workflow also fails when a change has no evidence, when "How to test" has no steps, or when a box is not ticked. Tick a box only after you have done what it says.

- [ ] The `build` (`Quality gate`), `e2e` (`E2E`) and `description` (`PR description`) checks pass on the latest commit. A docs-only pull request shows `e2e` as skipped. The `main` ruleset blocks the merge until `build`, `e2e` and `description` pass or are skipped and the branch is up to date with `main`.
- [ ] The branch name and commit messages follow the conventions (the git hooks check both).
- [ ] `README.md` is up to date if routes or setup changed.
- [ ] `git status` shows no stray files (`dist/`, `.env*`, screenshots).

## Attach screenshots

Attach screenshots and screen recordings with `gh --attach`. It uploads each file to GitHub's own storage. Never commit PR screenshots to a branch, such as `assets/<issue>-<topic>`: when the branch is deleted, the images in the pull request break.

`--attach` needs gh 2.99.0 or later. Check with `gh --version`. If it is older, stop and ask the orchestrator to update gh. Do not fall back to a branch.

Save the screenshots in the same temporary folder as the pull request body, outside the repo. In the body, reference each file by the same path that you pass to `--attach`:

```bash
# In body.md: ![Before: My Bookings at 390 px](./before.png) and ![After: My Bookings at 390 px](./after.png)
gh pr create --title "..." --body-file "$TMP/body.md" \
  --attach "$TMP/before.png#Before: My Bookings at 390 px" \
  --attach "$TMP/after.png#After: My Bookings at 390 px"
```

- `gh` rewrites each matching reference to the uploaded URL. Paths in a `--body-file` are relative to that file's folder, then to the working directory. If a path does not match, the reference stays local and shows as a broken image, and the file is added at the end of the body.
- Alt text goes after `#`. A video shows as a player and takes no alt text.
- You can attach at most 50 files per command. You need push access to the repo.

`gh pr edit` cannot attach files. To add screenshots after the pull request is open, for example after a review fix:

1. Post them in a comment: `gh pr comment <n> --body-file "$TMP/comment.md" --attach "$TMP/after.png#After: ..."`. It prints the comment URL, which ends in `#issuecomment-<id>`.
2. Read the uploaded URLs: `gh api repos/The-Alpaca-Factory/goooodstuff/issues/comments/<id> --jq .body`.
3. Put those URLs in the evidence table of the body, and run `gh pr edit <n> --body-file "$TMP/body.md"`. The description then always shows the latest evidence.

## Publish long evidence as a pull request artifact

A pull request artifact is a Markdown or HTML report attached to a pull request. It shows in the pull request's Artifacts tab, not in the description. The feature is a GitHub public preview and can change. See [Adding artifacts to a pull request](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/adding-artifacts-to-a-pull-request).

An artifact adds to the description; it never replaces it. The description keeps its evidence table and key screenshots, and the `PR description` workflow still checks them. Publish an artifact only when the evidence is long:

- more than 4 screenshots, or
- command or test output longer than about 30 lines.

Use only these names:

| Name             | Content                                                  |
| ---------------- | -------------------------------------------------------- |
| `ui-walkthrough` | Markdown with every screenshot of the change, at 390 px. |
| `test-output`    | Long command or test output, in a Markdown code block.   |

Before you publish, check that the extension is installed: `gh extension list | grep github/gh-pr-artifact`. If it is missing, stop and ask the orchestrator to install it (`gh extension install github/gh-pr-artifact`), as for a `gh` older than 2.99.0.

Write the report in the same temporary folder as the pull request body. Reference each screenshot by the same path that you pass to `--attach`, and put the alt text after `#`:

```bash
# Markdown with screenshots
gh pr-artifact publish <pr-url> --name ui-walkthrough --body-file "$TMP/walkthrough.md" \
  --attach "$TMP/discover.png#Discover at 390 px" \
  --attach "$TMP/listing.png#Listing at 390 px"

# Long output
gh pr-artifact publish <pr-url> --name test-output --body-file "$TMP/test-output.md"

# An HTML report
gh pr-artifact publish <pr-url> "$TMP/report.html"
```

- An artifact belongs to the pull request's head commit when you publish it. After a fix, publish again with the same `--name` only when the evidence changed. The artifact then gets a new version that belongs to the new head. Publishing only updates your own artifact: another user's artifact with the same name stays as it is. Do not publish again for commits that do not change the evidence.
- Add one line to the description that names the artifact, for example `Full walkthrough: see the ui-walkthrough artifact.`
- If `gh pr-artifact publish` fails for any other reason, for example during a preview outage, put the evidence in the description with `gh --attach` (see [Attach screenshots](#attach-screenshots)) and say in the description that the artifact could not be published.
- Only the author of the pull request (the worker or a person) publishes artifacts. The reviewer publishes none.

Example: [#604](https://github.com/The-Alpaca-Factory/goooodstuff/pull/604) publishes a `test-output` artifact.
