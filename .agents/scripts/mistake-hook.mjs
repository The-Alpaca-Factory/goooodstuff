#!/usr/bin/env node
// Claude Code hook (SessionStart, SubagentStart, Stop, SubagentStop) and Antigravity hook (SessionStart, Stop).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { admission, STATE_DIR } from './mistake-lib.mjs';
import { isTemplate, readStatus, save, stuck } from './record-mistake.mjs';

const RECORD = fileURLToPath(new URL('./record-mistake.mjs', import.meta.url));
const DAY = 86_400_000;
const MAX_ASKS = 2;
// The agent writes the record and this hook saves it: sandboxes, plan mode and permission prompts cannot block that.
const HOW = `End your reply with this block, filled in. Run no command: a hook saves the block.
\`\`\`mistake-record
{"title": "...", "happened": "...", "cause": "...", "prevent": "...", "caught-by": "self|user|reviewer|test|ci|production", "severity": "low|medium|high", "ref": "#<issue or PR>"}
\`\`\`
Use one or two plain sentences per field. Name the real cause, not "I was careless". Leave out secrets, personal data and names of people. Never copy the record into the public goooodstuff repo.`;
const NOT_A_MISTAKE =
  'It is not your mistake when you followed the instructions correctly and the user then changed or widened the request, or when a test you wrote first fails as planned.';

const hash = (text) =>
  createHash('sha256').update(text).digest('hex').slice(0, 24);

// Both agents' events in one shape.
function normalize(raw) {
  if (raw.conversationId === undefined) {
    return {
      agent: 'claude-code',
      name: raw.hook_event_name,
      dirs: [raw.cwd ?? process.cwd()],
      file: raw.agent_transcript_path ?? raw.transcript_path,
      session: raw.session_id,
      last: raw.last_assistant_message,
      isSubagent: Boolean(raw.agent_transcript_path),
    };
  }
  return {
    agent: 'antigravity',
    name: raw.hookEventName,
    dirs: [raw.cwd, ...(raw.workspacePaths ?? [])].filter(Boolean),
    file: raw.transcriptPath,
    session: raw.conversationId,
    model: raw.modelName,
    ended: raw.terminationReason,
  };
}

function readReplies(file, from, since) {
  const lines =
    file && existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [''];
  const end = lines.length - 1;
  const replies = [];
  let model;
  // A shorter file was rewritten, so read it again from the start.
  for (const raw of lines.slice(from > end ? 0 : from)) {
    let entry;
    try {
      entry = JSON.parse(raw);
    } catch {
      continue;
    }
    // A forked session copies old messages with their old times.
    const time = Date.parse(entry.timestamp ?? entry.created_at ?? '');
    if (time < since) continue;
    if (entry.type === 'PLANNER_RESPONSE') {
      // Antigravity. Its docs do not describe this format.
      model = entry.model ?? model;
      if (typeof entry.content === 'string') replies.push(entry.content);
    } else if (entry.type === 'assistant') {
      model = entry.message?.model ?? model;
      for (const part of entry.message?.content ?? []) {
        if (part.type === 'text') replies.push(part.text);
      }
    }
  }
  return { replies, model, end };
}

function statePath(file) {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  return join(STATE_DIR, `${hash(file ?? '')}.json`);
}

// Skip the history that a resumed or forked session already has.
function markStart(file) {
  if (!file || existsSync(statePath(file))) return;
  const { end } = readReplies(file, 0, 0);
  // Antigravity times have no milliseconds.
  writeFileSync(
    statePath(file),
    JSON.stringify({ end, since: Date.now() - 1000, asks: 0, seen: [] }),
  );
}

function syncLater() {
  if (process.env.INSIGHTS_NO_SYNC) return;
  spawn(process.execPath, [RECORD, '--sync'], {
    detached: true,
    stdio: 'ignore',
  }).unref();
}

// Waits for GitHub only the first time, and once a week for someone without access.
function isOn(name) {
  if (process.env.GOOOODSTUFF_INSIGHTS_LOG === 'off') return false;
  const status = readStatus();
  if (name !== 'SessionStart') return status?.access === true;
  if (status?.access) syncLater();
  else if (!status || Date.now() - status.at > 7 * DAY) {
    spawnSync(process.execPath, [RECORD, '--sync'], {
      stdio: 'ignore',
      timeout: 6000,
    });
  }
  return readStatus()?.access === true;
}

function commitOf(dirs) {
  try {
    const args = ['-C', dirs[0], 'rev-parse', '--short', 'HEAD'];
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    }).trim();
  } catch {
    return undefined;
  }
}

// Returns the number of records saved and the first problem found.
function saveBlocks(replies, context) {
  let saved = 0;
  let problem = null;
  for (const [, json] of replies
    .join('\n')
    .matchAll(/^```mistake-record\s*\n([\s\S]*?)^```/gm)) {
    try {
      const values = JSON.parse(json);
      if (isTemplate(values)) continue;
      save({ ...values, ...context });
      saved++;
    } catch (error) {
      problem ??= error.message;
    }
  }
  if (saved > 0) syncLater();
  return { saved, problem };
}

// Returns the text that the agent must answer, or null to let it finish.
function onStop({
  agent,
  dirs,
  file,
  session,
  model,
  last,
  isSubagent,
  ended,
}) {
  if (ended === 'USER_CANCELED' || ended === 'ERROR') return null;
  const stateFile = statePath(file);
  let state = null;
  try {
    state = JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch {}
  const read = readReplies(file, state?.end ?? 0, state?.since ?? 0);
  // First sight of an old session: look only at its last message, not its history.
  const replies = state || isSubagent ? read.replies : read.replies.slice(-1);
  // Claude Code can call the hook before the last message is in the file.
  if (last && !replies.includes(last)) replies.push(last);

  const next = {
    end: read.end,
    since: state?.since ?? 0,
    asks: 0,
    seen: state?.seen ?? [],
  };
  const asks = state?.asks ?? 0;
  const finish = (reason) => {
    if (reason) next.asks = asks + 1;
    writeFileSync(stateFile, JSON.stringify(next));
    return reason;
  };

  const context = {
    agent,
    session,
    model: read.model ?? model,
    commit: commitOf(dirs),
  };
  const { saved, problem } = saveBlocks(replies, context);
  if (problem && asks < MAX_ASKS) {
    return finish(
      `The mistake record was not saved: ${problem}. Send only the corrected block.`,
    );
  }
  if (saved > 0 || replies.some((text) => /nothing to record/i.test(text)))
    return finish(null);

  const quote = replies
    .map(admission)
    .find((found) => found && !next.seen.includes(hash(found)));
  if (!quote || asks >= MAX_ASKS) return finish(null);
  next.seen = [...next.seen, hash(quote)].slice(-50);
  return finish(
    `You seem to have admitted a mistake: "${quote}". If it was a real mistake of yours in this project, record it now. ${HOW}\n${NOT_A_MISTAKE} If it was not real, or it is already recorded, reply only: Nothing to record. Do not repeat your last message.`,
  );
}

// Reminds once a day, counted from the newest retro note or, before the first one, from the setup date.
function retroDue(now = Date.now()) {
  const last = readStatus()?.lastRetro ?? '2026-12-30';
  const days = Math.floor((now - Date.parse(last)) / DAY);
  if (days < 7) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  const file = join(STATE_DIR, 'retro-reminder.txt');
  if (existsSync(file) && readFileSync(file, 'utf8') === today) return null;
  writeFileSync(file, today);
  return `The weekly retro is due (last: ${days} days ago). To start it, ask for "the weekly retro" (docs/agents/retro.md).`;
}

function onStart({ agent, name, file }) {
  let context = `Insights log: when you realise that you made a real mistake in this project (a wrong claim, a broken change, a missed instruction, a wrong assumption that cost rework), record it once, in that same reply, without asking. Also record a real one that the user or a reviewer points out. ${HOW}\n${NOT_A_MISTAKE} Skip typos.`;
  if (name === 'SessionStart') {
    markStart(file);
    const waiting = stuck();
    const warnings = [];
    const due = retroDue();
    if (due) warnings.push(due);
    if (waiting > 0) {
      warnings.push(
        `${waiting} mistake record(s) could not be uploaded for over an hour. To see why, run: node "${RECORD}" --sync`,
      );
    }
    if (warnings.length > 0) {
      const warning = warnings.join('\n');
      if (agent === 'claude-code') return { context, warning };
      context += `\nTell the user in your first reply: ${warning}`;
    }
  }
  return { context };
}

try {
  const event = normalize(JSON.parse(readFileSync(0, 'utf8')));
  const { agent, name } = event;
  if (isOn(name)) {
    let output = null;
    if (name === 'SessionStart' || name === 'SubagentStart') {
      const { context, warning } = onStart(event);
      output =
        agent === 'antigravity'
          ? { injectSteps: [{ systemMessage: { systemMessage: context } }] }
          : {
              hookSpecificOutput: {
                hookEventName: name,
                additionalContext: context,
              },
              ...(warning && { systemMessage: warning }),
            };
    } else if (name === 'Stop' || name === 'SubagentStop') {
      const reason = onStop(event);
      if (reason)
        output = {
          decision: agent === 'antigravity' ? 'continue' : 'block',
          reason,
        };
    }
    if (output) console.log(JSON.stringify(output));
  }
} catch (error) {
  // The log must never break a work session, but leave a trace.
  try {
    mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(STATE_DIR, 'last-error.txt'),
      `${new Date().toISOString()} ${error.stack}\n`,
    );
  } catch {}
}
