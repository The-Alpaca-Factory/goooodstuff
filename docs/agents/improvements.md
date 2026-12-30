# Improvement ledger

One row for each change to how agents work. The weekly retro (`docs/agents/retro.md`) adds the results. Keep every row, because a removed change is also a lesson.

| Merged     | Change                                                                                         | Cause                                                                    | Metric and baseline                                                                                | Check on   | Result |
| ---------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ---------- | ------ |
| 2026-12-28 | #917 and #919: the description check runs on every push, and an Antigravity hook runs it first | Pull requests were opened without an issue link or evidence              | Branches with a failed description check: 34 of 326. They landed together, so judge them together. | 2027-01-11 |        |
| 2026-12-28 | #921: E2E runs on every pull request, so the ruleset can require it                            | Redesigns merged with failing E2E, then needed repair (#905, #910, #914) | Failed dev deploys: 15 of 338                                                                      | 2027-01-11 |        |
|            | #958: agents read user interviews before they grill a product issue                            | What users said was stored, but nothing told a planning agent to read it | Agent Briefs with a "User evidence" line: 0. Interviews stored: 0                                  |            |        |
