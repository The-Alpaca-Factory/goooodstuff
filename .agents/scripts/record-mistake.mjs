#!/usr/bin/env node
// Saves agent mistakes and pushes them to the private repo. See docs/agents/insights-log.md.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { redact, REPO, STATE_DIR } from './mistake-lib.mjs';

const OUTBOX = join(STATE_DIR, 'outbox');
const LOCK = join(STATE_DIR, 'flush.lock');
const STATUS = join(STATE_DIR, 'status.json');
const AGENTS = ['claude-code', 'antigravity', 'other'];
const CAUGHT = ['self', 'user', 'reviewer', 'test', 'ci', 'production'];
const SEVERITY = ['low', 'medium', 'high'];
const MAX = 1000;
// The log judges the process, not a person. The address belongs to no GitHub account.
const AUTHOR = {
  name: 'Insights Bot',
  email: 'insights-bot@goooodstuff.invalid',
};

const line = (value) =>
  redact(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX);
const hasWords = (value) => /\p{L}{2}/u.test(value);

// The empty example from the instructions, for example when an agent quotes it.
export const isTemplate = (v) =>
  !hasWords(String(v?.title ?? '')) && !hasWords(String(v?.happened ?? ''));

export function buildRecord(v, now = new Date()) {
  const text = {};
  for (const key of ['title', 'happened', 'cause', 'prevent']) {
    text[key] = line(v[key]);
    if (!hasWords(text[key])) throw new Error(`${key} is required, in words`);
  }
  const pick = (key, allowed, fallback) => {
    const value = v[key] ?? fallback;
    if (!allowed.includes(value))
      throw new Error(`${key} must be one of: ${allowed.join(', ')}`);
    return value;
  };
  const caught = pick('caught-by', CAUGHT, 'self');
  const severity = pick('severity', SEVERITY, 'low');
  const agent = pick('agent', AGENTS, 'other');
  const safe = (value) =>
    /^[\w.:/-]{1,80}$/.test(value ?? '') ? value : 'unknown';
  const title = text.title.slice(0, 120);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)
    .replace(/^-|-$/g, '');
  // The same record always gets the same name, so GitHub keeps only one.
  const id = createHash('sha256')
    .update(`${title}\n${text.happened}`.toLowerCase())
    .digest('hex')
    .slice(0, 8);
  const body = `---
date: ${now.toISOString()}
agent: ${agent}
model: ${safe(v.model)}
session: ${safe(v.session)}
commit: ${safe(v.commit)}
caught_by: ${caught}
severity: ${severity}
ref: ${JSON.stringify(line(v.ref) || 'none')}
---

# ${title}

**What happened:** ${text.happened}

**Cause:** ${text.cause}

**Could have prevented it:** ${text.prevent}
`;
  return {
    name: `${now.toISOString().slice(0, 10)}-${slug || 'mistake'}-${id}.md`,
    body,
  };
}

export function save(values) {
  const { name, body } = buildRecord(values);
  mkdirSync(OUTBOX, { recursive: true, mode: 0o700 });
  writeFileSync(join(OUTBOX, name), body, { mode: 0o600 });
}

const sleep = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const gh = (args, input) =>
  execFileSync('gh', ['api', ...args], {
    encoding: 'utf8',
    // Desktop apps start without the Homebrew folders in PATH.
    env: {
      ...process.env,
      PATH: `${process.env.PATH ?? ''}:/opt/homebrew/bin:/usr/local/bin`,
    },
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 20000,
  });

// One sender at a time: parallel commits to one branch conflict.
function withLock(work) {
  for (let i = 0; ; i++) {
    try {
      mkdirSync(LOCK);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > 120_000)
          rmSync(LOCK, { recursive: true, force: true });
      } catch {}
      if (i === 300) throw new Error('another session is still sending');
      sleep(100);
    }
  }
  try {
    return work();
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}

function send(name) {
  const file = join(OUTBOX, name);
  const payload = JSON.stringify({
    message: `chore(mistakes): record ${name.slice(0, -3)}`,
    content: readFileSync(file).toString('base64'),
    author: AUTHOR,
    committer: AUTHOR,
  });
  for (let attempt = 1; ; attempt++) {
    try {
      gh(
        [
          '-X',
          'PUT',
          `repos/${REPO}/contents/mistakes/${name}`,
          '--input',
          '-',
          '--silent',
        ],
        payload,
      );
      break;
    } catch (error) {
      const text = `${error.stdout}${error.stderr}`;
      // GitHub asks for a sha when the file already exists: it is stored.
      if (/HTTP 422/.test(text) && /sha/.test(text)) break;
      if (attempt === 4 || !/HTTP 409/.test(text)) throw error;
      sleep(attempt * 500);
    }
  }
  rmSync(file, { force: true });
}

// What the last contact with GitHub said, or null before the first one.
export function readStatus() {
  try {
    return JSON.parse(readFileSync(STATUS, 'utf8'));
  } catch {
    return null;
  }
}

// This repo is public, so the log is on only for someone who can write to the private one.
function checkAccess() {
  let access = false;
  try {
    const answer = gh([
      `repos/${REPO}`,
      '--jq',
      '.private == true and .permissions.push == true',
    ]);
    access = answer.trim() === 'true';
  } catch (error) {
    // Only GitHub can say no. Offline or signed out changes nothing.
    if (!/HTTP 40[34]/.test(String(error.stderr))) throw error;
  }
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(
    STATUS,
    JSON.stringify({ ...readStatus(), access, at: Date.now() }),
  );
  return access;
}

function readLastRetro() {
  const names = gh([`repos/${REPO}/contents/retros`, '--jq', '.[].name']);
  const lastRetro = names
    .split('\n')
    .filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n))
    .sort()
    .at(-1)
    ?.slice(0, 10);
  writeFileSync(STATUS, JSON.stringify({ ...readStatus(), lastRetro }));
}

// Checks access, sends what waits and looks up the last retro.
export function sync() {
  if (!checkAccess()) return { access: false, sent: 0, errors: [] };
  const result = { access: true, ...flush() };
  readLastRetro();
  return result;
}

function flush() {
  mkdirSync(OUTBOX, { recursive: true, mode: 0o700 });
  return withLock(() => {
    const names = readdirSync(OUTBOX).filter((n) => n.endsWith('.md'));
    const result = { sent: 0, errors: [] };
    if (names.length === 0) return result;
    for (const name of names) {
      try {
        send(name);
        result.sent++;
      } catch (error) {
        result.errors.push(
          `${name}: ${String(error.stderr || error.message)
            .trim()
            .slice(0, 200)}`,
        );
      }
    }
    return result;
  });
}

// Records that have waited over an hour, so the user hears about a broken upload.
export function stuck(now = Date.now()) {
  try {
    return readdirSync(OUTBOX).filter(
      (n) => now - statSync(join(OUTBOX, n)).mtimeMs > 3_600_000,
    ).length;
  } catch {
    return 0;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const option = { type: 'string' };
  try {
    const { values } = parseArgs({
      options: {
        title: option,
        happened: option,
        cause: option,
        prevent: option,
        'caught-by': option,
        severity: option,
        ref: option,
        agent: option,
        sync: { type: 'boolean' },
      },
    });
    if (!values.sync) save(values);
  } catch (error) {
    console.error(`Not recorded: ${error.message}`);
    process.exit(1);
  }
  try {
    const { access, sent, errors } = sync();
    if (!access)
      throw new Error(`No write access to ${REPO}, or it is not private.`);
    console.log(`Pushed ${sent} record(s) to ${REPO}.`);
    if (errors.length > 0) throw new Error(errors.join('\n'));
  } catch (error) {
    console.error(
      `Some records wait in ${OUTBOX}. The next session retries. ${String(error.stderr || error.message).trim()}`,
    );
    process.exit(2);
  }
}
