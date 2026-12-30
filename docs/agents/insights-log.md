# Insights log

Agents record their own mistakes in a private repo of the maintainers. The weekly retro reads the records to find where a check or an instruction is missing. A record is not used to judge a person.

## What happens

Hooks run in Claude Code (`.claude/settings.json`) and Antigravity (`.agents/hooks.json`):

1. **At the start of a session,** the hook tells the agent to record a real mistake when it notices one, or when a user or reviewer points one out.
2. **At the end of a turn,** it looks for an admission such as "I was wrong", in English or Thai. If the agent recorded nothing, the hook asks.
3. The agent writes a `mistake-record` block in its reply. The hook saves it and sends it with your `gh`. If that fails, the record waits on your computer and the next session retries.

You need Node and a signed-in `gh`. The hook is off when your account cannot write to the private repo, so a contributor from outside sees nothing.

## What is sent

- **Sent:** the title, what happened, the cause, how to prevent it, who caught it, the severity, the reference, the tool, the model, the session ID and the short commit. The commit shows "Insights Bot" as its author, not you. The upload uses your own access, so the private repo's activity page still shows your GitHub account.
- **Never sent:** your prompts, the conversation or your files.

The hook removes common secrets, email addresses, phone numbers and home folder names. It cannot find all of them, and it cannot find names of people. Every member of the organization can read the records, so check a block that looks wrong and tell the maintainers.

This repo is public. Never copy a record into an issue, a pull request or a file here.

## Turn it off

Set `GOOOODSTUFF_INSIGHTS_LOG=off` in your environment. In Claude Code, you can put it under `env` in `.claude/settings.local.json`.

## Add an interview or user feedback

Do not put it in this repo. Copy `templates/interview.md` in the private repo to `interviews/`, fill it in, and push it. Get the person's consent first, and leave out names, contact details and recordings.

## If it does not work

- Run `node .agents/scripts/record-mistake.mjs --sync`. It sends what waits, or says why it cannot.
- Read `last-error.txt` in `~/.local/state/goooodstuff-insights/`. The hook writes its own errors there and never stops your work.
- In the Antigravity desktop app, trust the repo folder. Hooks do not run before that.
- After you get access to the private repo, delete `status.json` in the same folder. The hook checks again only once a week.
