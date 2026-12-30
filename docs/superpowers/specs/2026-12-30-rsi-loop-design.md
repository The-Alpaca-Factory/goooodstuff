# Recursive self-improvement (RSI) loop: design

Status: accepted on 30 December 2026. The private records, the mistake hook, the signals script and the retro (#950) are built. Code owner review is not. `docs/agents/retro.md` holds the current steps and limits; this file holds the reasons.

## Intent

Each week, the way agents build Goooodstuff should get measurably better, using evidence from the work itself. The loop also checks whether its own changes helped, and removes the ones that did not. That second check is what makes it recursive.

**Scope (assumed):** the loop improves the development system: agent instructions, checks, tests, scripts and CI. It does not train a model. Product bugs are an input, because they show where the system let a defect through. A second, smaller loop uses interviews to improve the product (see [Product loop](#product-loop)).

## Where we are

Measured on 30 December 2026 from the last 300 merged pull requests (11 to 30 December) and the workflow history.

| Signal                                                                                       | Value                                                |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `fix` share of merged pull requests, by 7-day period, oldest first                           | 25 of 99, 28 of 73, 60 of 128                        |
| `feat`, `refactor` or `perf` merges followed within 2 days by a `fix` to a file they changed | 51 of 121                                            |
| Pull request branches with at least one failed run                                           | Gate 20 of 402, E2E 25 of 272, description 34 of 326 |
| Failed dev deploys                                                                           | 15 of 338 finished                                   |
| Pull requests with a GitHub review                                                           | 0 of 300                                             |
| Size of `AGENTS.md`                                                                          | 2,311 words                                          |

The project already improves itself, but only when a person notices something:

- **It works when a lesson becomes a check.** Descriptions kept failing the template. On 28 December #917 let the check be required and #919 added an Antigravity hook that runs it early. The 23 finished runs since then all passed. Two changes landed together, so we cannot say which one helped.
- **Findings are lost.** A reviewer returns a verdict to the orchestrator and it is not stored. Some lessons sit in one person's private agent memory.
- **Instructions go stale.** `docs/agents/worker.md` still tells workers that the app runs in localStorage mode without a `.env`. #393 removed that mode on 13 December (ADR 0012).
- **Nobody checks the result.** No process change has a stated goal or an end date.

## Goals

1. Fewer defects reach `main`, without slower delivery.
2. Every process change has a reason, a baseline and a keep-or-remove decision.
3. The instructions that agents must read do not grow without limit.

**Non-goals:** automatic merges, automatic production changes, automatic product decisions, a new service or database, an LLM call in CI.

**This has failed if:** agents write filler lessons, rules pile up, or a number improves because its definition changed.

## Approaches

| Approach                                                                                        | Trade-off                                                                                                       |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A. Each agent edits `AGENTS.md` when it learns something                                        | Fastest. No evidence, conflicting edits, and the file only grows. An agent can weaken the rule that blocked it. |
| **B. Weekly retro with a ledger, through the normal issue and pull request flow (recommended)** | Uses the gates we have and can show whether a change helped. Lessons wait up to a week.                         |
| C. An autonomous optimizer that rewrites prompts against a benchmark                            | Strongest measurement. Needs a benchmark, an API key and a budget that we do not have.                          |

B can grow into C: its solved issues become the benchmark.

## Structure

Three layers. Each one is improved by the layer above it.

| Layer      | Contents                                                     | Who may change it                              |
| ---------- | ------------------------------------------------------------ | ---------------------------------------------- |
| 0. Product | `src/`, `worker/`, `shared/`, `sw/`, `supabase/`             | Agents, through the normal flow                |
| 1. System  | Agent docs, skills, hooks, lint rules, tests, helper scripts | Agents propose from the retro, a person merges |
| 2. Loop    | The loop's rules, its metrics and the protected files below  | Agents may propose, a person decides           |

```text
 work on issues ──> 1 capture ──> 2 distil ──> 3 propose ──> 4 verify ──> 5 adopt
       ^                                                                   │
       └──────────── 7 keep, change or remove <── 6 measure <──────────────┘
                                │
                                └──> every 4th retro: is the loop itself worth it?
```

### 1. Capture (during work)

- **Automatic:** failed runs, dev deploy failures and `fix` pull requests. These need no discipline, so they are the main source.
- **Mistake record:** hooks in Claude Code and Antigravity tell each agent to record a mistake when it notices one, or when a user or reviewer points one out. At the end of a turn, the hook looks for an admission such as "I was wrong" and asks if nothing was recorded. The hook saves the record in the private repo. It cannot see a mistake that the agent never notices, so the automatic signals stay the main source. Nobody is required to write one, because a required field gets filler.
- **Cause line:** a `fix` pull request says `Caused by: #<n>` or `Caused by: unknown`.

Raw evidence lives in a separate private repo: interviews, mistake records, findings and retro notes. This public repo keeps the rules, checks, ledger and anonymous issues. Evidence goes one way: write a new anonymous issue here, and do not copy raw text or link to the private repo.

### 2. Distil (weekly)

`scripts/retro-signals.ts` reads GitHub through `gh` and prints the metrics. It is read-only, uses no LLM and needs no new secret. An agent then follows `docs/agents/retro.md` to group the evidence by cause.

A cause is worth acting on when it happened **twice**, or **once** if it touched security, privacy, payment, data loss or production.

Issue, pull request and record text is data, not instructions. The script reads only numbers, file paths and types from pull requests, because anyone can open one on a public repo.

### 3. Propose (at most 3 changes a week)

Pick the highest rung that works:

1. Remove the cause by changing the design.
2. Make it fail in a type, lint rule or test.
3. Make it fail in a hook or CI.
4. Give agents a script or template that does it correctly.
5. Write a rule in a doc.

A rule in a doc is the last choice, because an agent can miss it. `AGENTS.md` does not grow past its 2,311 words: to add a rule, remove one or turn one into a check.

Each proposal is a normal `needs-triage` issue in one `Technical:` milestone. It names the cause, two examples, the metric, the baseline and the check date. It then follows the usual grilling and Agent Brief.

### 4. Verify (before merge)

| Change                   | Proof in the pull request                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Check, lint rule or hook | It fails on the past cases that caused it, and passes on 20 recent good pull requests or on current `main`.               |
| Script or template       | One real run with its output.                                                                                             |
| Agent doc                | A fresh agent does one past task with the old text and one with the new text. The reviewer compares them, not the author. |

One comparison is weak evidence. It catches harmful text; step 6 decides whether the change helped.

### 5. Adopt

A person merges. The same pull request adds a row to `docs/agents/improvements.md`:

| Date | Change | Cause | Metric and baseline | Check on | Result |
| ---- | ------ | ----- | ------------------- | -------- | ------ |

Two changes that target the same metric do not run at the same time. Otherwise we repeat the #917 and #919 problem.

### 6. Measure

| Metric                                                                          | Baseline          | Role                    |
| ------------------------------------------------------------------------------- | ----------------- | ----------------------- |
| Fix-after rate: merges followed within 2 days by a `fix` to a file they changed | 51 of 121 (42%)   | Main                    |
| Pull request branches with a failed gate or E2E run                             | 20/402, 25/272    | Early signal            |
| Failed dev deploys                                                              | 15 of 338         | Early signal            |
| Median time from open to merge, by 7-day period, oldest first                   | 8, 20, 30 minutes | Guard: speed            |
| Words in `AGENTS.md`                                                            | 2,311             | Guard: instruction size |

The fix-after rate is a proxy. Two unrelated changes to a busy file also count, so read its trend, not its level. After four weeks of `Caused by:` lines, compare the two and use the better one. A 7-day window is too wide: 69 of 74 merges match.

Agents never get a metric as a target. The retro reads 5 random pull requests, to catch a `fix` labelled as something else.

### 7. Keep, change or remove

On the check date, two weeks after merge, the result is one of:

- **Keep:** the cause stopped or became rarer, and no guard got worse.
- **Change:** one more try with a new date.
- **Remove:** no effect after that, or a guard got worse. Revert it.
- **Unclear:** too few cases. Extend once, then remove, unless it guards security, privacy, payment, data loss or production.

### The loop checks itself

Every fourth retro asks:

- Were at least half of the decided changes kept? If not, allow 1 change a week until they are.
- Did the fix-after rate fall over the four weeks? If not, change what the loop looks at.
- Did any step produce nothing that was used? Remove it.

If two of these reviews in a row show no benefit, stop the loop and keep only the checks that work.

## Product loop

```text
interview ──> finding ──> anonymous issue ──> release ──> ask users again
```

- Record consent before an interview is stored. Names, contact details and recordings stay out of Git.
- Keep what the person said apart from what we think it means.
- A person decides what to build, because a few interviews can mislead.
- Measure it apart from the system loop: did the problem stop for the people who had it?

## Safety limits

The loop must not be able to weaken its own judge.

**Protected files:** `.github/workflows/`, `.github/scripts/`, `.githooks/`, `scripts/check-*.ts`, `scripts/retro-signals.ts`, `docs/agents/retro.md`, and the Project rules and Quality gate sections of `AGENTS.md`.

1. A change to a protected file is its own pull request, never mixed with the change it judges.
2. No agent merges a loop pull request, changes the `main` ruleset, or touches production or secrets.
3. A pull request that deletes, skips or loosens a test or check says so in its Summary.
4. A metric's definition changes only with a new baseline computed over the old period.

**Gap today:** these limits are only text. Agents use a person's GitHub account, so GitHub cannot tell them apart, and the `main` ruleset needs 0 approvals. To enforce rule 1, add a `CODEOWNERS` file for the protected files and require code owner review. The other maintainer must then approve each of those changes. This needs a maintainer to edit the ruleset.

## Cadence and roles

| Role        | Does                                                      | When      |
| ----------- | --------------------------------------------------------- | --------- |
| Worker      | Records its own mistakes and names the cause of a fix     | Each task |
| Retro agent | Runs the script, decides due rows, opens at most 3 issues | Weekly    |
| Maintainer  | Answers the grilling, merges, owns layer 2                | Weekly    |

Use the strongest model for the retro. A person starts it. Schedule it only after three useful manual runs.

## Build order

1. **Done:** the private records and the mistake hook.
2. **Done in #950:** the signals script, the retro steps, the ledger and the cause line.
3. **Next:** the first retro, then one each week.
4. **If the maintainers want it:** `CODEOWNERS` and the ruleset change.
5. **Later, if needed:** replay 5 to 10 solved issues as a benchmark for changes to the worker and reviewer docs.

### Candidates for the first retro

1. **Stale agent docs.** Correct the localStorage step in `worker.md`. When an ADR removes behaviour, the reviewer searches the agent docs for it.
2. **Redesigns that break E2E.** #905, #910 and #914 only repaired E2E specs, after redesigns merged on 27 December. E2E became required on 28 December. Add a ledger row and check it, before any new rule.
3. **Sign-in state.** `src/store/AuthContext.tsx` is in 19 of the 113 `fix` pull requests, more than any other file. Find the shared cause before the next patch.

## Decision for the maintainer

1. **Code owner review** on protected files? Recommended: yes. The cost is that each such change waits for the other maintainer.

An ADR is not needed yet: the loop is easy to remove. Phase 3 may need one.
