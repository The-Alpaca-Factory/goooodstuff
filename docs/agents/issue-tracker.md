# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies. The Feature and Bug issue forms (`.github/ISSUE_TEMPLATE/`) make their fields required only in the GitHub web form, so a body from `gh` must use the same headings: Problem, Scope, Acceptance criteria and Out of scope for a feature; Steps to reproduce, Expected result, Actual result, Screen width and browser, and Acceptance criteria for a bug. Add the `needs-triage` label and a milestone: `--label needs-triage --milestone "<milestone title>"`.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Milestones

Every issue has exactly one milestone. Set it when you create the issue. An issue with no milestone does not show in the board's milestone swimlanes or in the Discord post when its milestone is finished, and the `Triage gate` refuses `ready-for-agent` and `ready-for-human` on it.

Each milestone title starts with its kind:

| Kind         | Use it when                                                                                                              | Example                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `Business:`  | Guests, Hosts or Admins see or can do something new or different, or the work gates launch, legal compliance or revenue. | `Business: MVP product rules`                      |
| `Technical:` | The work changes code, tests, tooling, CI, infrastructure or process, and users see no change.                           | `Technical: Architecture and code health refactor` |

Pick the kind from the milestone's outcome, not from one issue's type: a `test:` issue can sit in a `Business:` milestone. Keep business and technical work in separate milestones; when a review finds both, split them (for example, `Technical: Architecture and code health refactor` and `Business: Behaviour fixes from the architecture review`).

- **List milestones**: `gh api 'repos/The-Alpaca-Factory/goooodstuff/milestones?state=open' --jq '.[] | "\(.number) \(.title)"'`.
- **Set an issue's milestone**: `gh issue edit <n> --milestone "<milestone title>"`.
- **Create a milestone**: `gh api -X POST repos/The-Alpaca-Factory/goooodstuff/milestones -f title="Business: <outcome>" -f description="<what is done when it closes>"`.
- **Find issues with no milestone**: `gh issue list --state open --search "no:milestone"`.

A pull request takes the milestone of the first issue it links (`Closes #<n>` or `Refs #<n>`): the `PR description` workflow copies it when the PR is opened or its description changes. If it warns that no linked issue has a milestone, give the issue one and edit the PR description.

The `Close milestone` workflow closes a milestone when its last open issue closes. To add an issue to a closed milestone, reopen the milestone first.

## Project board

The board **Goooodstuff** is at https://github.com/orgs/The-Alpaca-Factory/projects/1 (owner `The-Alpaca-Factory`, project number `1`). It is linked to this repo and shows on the repo's Projects tab.

The board must be owned by `The-Alpaca-Factory`, the same organization that owns this repo. GitHub links a project to a repo only when both have the same owner, and the auto-add workflow works only for linked repos.

The board's workflows add each new issue, pull request and sub-issue from this repo, and set its Status to `Backlog`. They also move items to `In review` and `Done` (see [Status flow](#status-flow)). Set `Ready` by hand. Whoever starts work on an issue sets `In progress` (see [Claim an issue](#claim-an-issue)).

Give every open issue a Priority and a Size when you set it to `Ready` (see [Fields](#fields)).

Use these commands to add an item that the workflows missed, or to set a Status by hand.

- **Add an item**: `gh project item-add 1 --owner The-Alpaca-Factory --url <issue-or-pr-url> --format json --jq .id`. This prints the item ID.
- **List items**: `gh project item-list 1 --owner The-Alpaca-Factory --format json`.
- **Set a field**: get the IDs with `gh project field-list 1 --owner The-Alpaca-Factory --format json`, then `gh project item-edit --project-id <project-id> --id <item-id> --field-id <field-id> --single-select-option-id <option-id>`. Get the project ID with `gh project view 1 --owner The-Alpaca-Factory --format json --jq .id`. Use the item ID from `item-add`: a lookup by URL can fail for a few seconds after the item is added.

### Claim an issue

Run this as soon as you start work on issue `<n>`, before you branch. It assigns you and sets the Status to `In progress`. `item-add` also adds the issue to the board if a workflow missed it, and returns the existing item ID if the issue is already there.

```bash
gh issue edit <n> --add-assignee @me
PROJECT_ID=$(gh project view 1 --owner The-Alpaca-Factory --format json --jq .id)
ITEM_ID=$(gh project item-add 1 --owner The-Alpaca-Factory --url https://github.com/The-Alpaca-Factory/goooodstuff/issues/<n> --format json --jq .id)
gh project item-edit --project-id "$PROJECT_ID" --id "$ITEM_ID" --field-id PVTSSF_lADOFcU55s4BuvWAzhsyWWM --single-select-option-id 3719bb4f
```

The field and option IDs are the board's Status field and its `In progress` option. If a command fails (for example, the `gh` token has no `project` scope: `gh auth refresh -s project`), stop and tell the human before you change any file.

### Fields

| Field    | Values                                                 |
| -------- | ------------------------------------------------------ |
| Status   | `Backlog`, `Ready`, `In progress`, `In review`, `Done` |
| Priority | `P0`, `P1`, `P2`                                       |
| Size     | `XS`, `S`, `M`, `L`, `XL`                              |

| Priority | Meaning                                                               |
| -------- | --------------------------------------------------------------------- |
| `P0`     | Do next. It unblocks other issues, or fixes a bug that users see now. |
| `P1`     | Needed before launch.                                                 |
| `P2`     | Can wait.                                                             |

| Size | Work                                                  |
| ---- | ----------------------------------------------------- |
| `XS` | Less than 1 hour                                      |
| `S`  | Up to half a day                                      |
| `M`  | 1 to 2 days                                           |
| `L`  | 3 to 5 days                                           |
| `XL` | More than 1 week. Split the issue before work starts. |

A tracking issue with sub-issues, such as #24, has a Priority but no Size. Its sub-issues carry the Size.

### Views

| View            | Layout | Filter                                | Grouping                            | Use it to                                                                                                                     |
| --------------- | ------ | ------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Needs human** | Table  | `-status:Done -label:ready-for-agent` | Status, sorted by Priority          | Find what a person must do: triage (`Backlog`), do the work (`Ready`, `In progress`), or review and merge a PR (`In review`). |
| **Overview**    | Board  | none                                  | Status columns, Milestone swimlanes | See all work and the progress of each milestone.                                                                              |
| **Agent queue** | Table  | `label:ready-for-agent status:Ready`  | none, sorted by Priority            | Pick the next issue for an agent. Skip an issue that has an open blocker.                                                     |

Labels are the only signal for who does the work. Keep the `ready-for-*` label and the Status in step: an issue with a `ready-for-*` label belongs in `Ready` or later, or it shows in no view except Overview.

### Status flow

| Status        | When                                                                             | Set by                                            |
| ------------- | -------------------------------------------------------------------------------- | ------------------------------------------------- |
| `Backlog`     | The issue is new or not yet triaged.                                             | Workflow "Item added to project"                  |
| `Ready`       | The issue is specified and has the `ready-for-agent` or `ready-for-human` label. | Hand                                              |
| `In progress` | Someone is assigned and work has started.                                        | The agent or person who claims the issue          |
| `In review`   | A pull request that links the issue is open.                                     | Workflow "Pull request linked to issue"           |
| `Done`        | The pull request is merged or the issue is closed.                               | Workflows "Pull request merged" and "Item closed" |

When an item's Status changes to `Done`, the "Auto-close issue" workflow closes the issue. The "Auto-archive items" workflow archives closed issues and merged pull requests 2 weeks after their last update (filter `is:issue,pr is:closed,merged updated:<@today-2w`). Archived items leave every view but stay searchable in the project's archive.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
