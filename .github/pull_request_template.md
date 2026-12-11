Closes #

<!-- Link the issue this PR finishes. Use "Refs #<number>" if the PR is only part of the issue. If no issue exists, create one first. -->

## Summary

<!-- One to three sentences: what changed and why. -->

## Changes and evidence

<!--
Add one row per change. Every row needs evidence that a reviewer can check without running the code.
The "PR description" check fails if a row has no evidence, or if the evidence is "N/A", "none", "TBD" or "TODO".

What counts as evidence:
- UI change: a screenshot or screen recording at about 390 px wide. Show before and after.
- Logic or state change: the steps you ran and the result you saw. For a saved-data change, show that old data still loads.
- Build, config or CI change: the command and its output, or a link to the CI run.
- Docs-only change: a link to the changed file in this PR.
-->

| Change | Evidence |
| ------ | -------- |
|        |          |

## How to test

<!-- Numbered steps that a reviewer can follow, with the expected result of each step. -->

1.

## Quality gate

<!-- Tick a box only after you have done it. -->

- [ ] `bun run build` passes.
- [ ] UI changes: checked at about 390 px wide, no console errors, back navigation is correct, and saved data still loads after a reload. Or: this PR changes no UI.

## Checklist

- [ ] This PR links an issue with `Closes #<number>` or `Refs #<number>`. If no issue existed, I created one with the Feature or Bug template.
- [ ] ADR added in `docs/adr/` (see "When to write an ADR" in `AGENTS.md`). Or: this PR makes no decision that is hard to reverse, surprising, and a real trade-off.
- [ ] `README.md` is up to date if routes or setup changed.
- [ ] The branch name and commit messages follow the conventions in `AGENTS.md`.
