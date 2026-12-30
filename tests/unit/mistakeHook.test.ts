import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { admission, redact } from '../../.agents/scripts/mistake-lib.mjs';
import { buildRecord } from '../../.agents/scripts/record-mistake.mjs';

const path = (name) =>
  fileURLToPath(new URL(`../../.agents/scripts/${name}`, import.meta.url));
const HOOK = path('mistake-hook.mjs');
const RECORD = path('record-mistake.mjs');
const GOOD = {
  title: 'Wrong claim',
  happened: 'It was wrong',
  cause: 'Not checked',
  prevent: 'Check it',
};
const block = (r) => `\`\`\`mistake-record\n${JSON.stringify(r)}\n\`\`\``;

const ON = {
  access: true,
  at: Date.now(),
  lastRetro: new Date().toISOString().slice(0, 10),
};

function setup(status = ON) {
  const cwd = mkdtempSync(join(tmpdir(), 'hook-'));
  execFileSync('git', ['init', '-q', cwd]);
  const file = join(cwd, 't.jsonl');
  const env = {
    ...process.env,
    INSIGHTS_STATE_DIR: join(cwd, 'state'),
    INSIGHTS_NO_SYNC: '1',
  };
  mkdirSync(join(cwd, 'state'));
  if (status)
    writeFileSync(join(cwd, 'state/status.json'), JSON.stringify(status));
  const run = (event) => {
    const r = spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify(event),
      env,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0);
    assert.ok(
      !existsSync(join(cwd, 'state/last-error.txt')),
      'the hook logged an error',
    );
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const add = (entry) => appendFileSync(file, `${JSON.stringify(entry)}\n`);
  const at = (t) => (t ?? new Date()).toISOString();
  const claude = {
    start: () =>
      run({
        hook_event_name: 'SessionStart',
        cwd,
        transcript_path: file,
        session_id: 's-1',
      }),
    say: (text, t) =>
      add({
        type: 'assistant',
        timestamp: at(t),
        message: { model: 'claude-x', content: [{ type: 'text', text }] },
      }),
    stop: (last) =>
      run({
        hook_event_name: 'Stop',
        cwd,
        transcript_path: file,
        session_id: 's-1',
        last_assistant_message: last,
      }),
  };
  const agyEvent = (event) =>
    run({
      conversationId: 'c-1',
      cwd: '',
      workspacePaths: [cwd],
      transcriptPath: file,
      ...event,
    });
  const agy = {
    start: () => agyEvent({ hookEventName: 'SessionStart' }),
    say: (content) =>
      add({
        type: 'PLANNER_RESPONSE',
        model: 'gemini-x',
        created_at: at(),
        content,
      }),
    stop: (terminationReason = 'NO_TOOL_CALL') =>
      agyEvent({ hookEventName: 'Stop', terminationReason }),
  };
  const outbox = () => {
    const dir = join(cwd, 'state/outbox');
    return existsSync(dir)
      ? readdirSync(dir).map((n) => readFileSync(join(dir, n), 'utf8'))
      : [];
  };
  return { cwd, file, env, claude, agy, outbox };
}

test('finds admissions', () => {
  for (const text of [
    'I was wrong about production.',
    "You're right, that's incorrect.",
    '**Correction:** I said Users would see no change.',
    'First, a correction: the 73% was mostly not guests.',
    'That was my oversight.',
    'I got that wrong.',
    'I gave you the wrong path earlier.',
    'I forgot to run the tests.',
    "I didn't check the file list before claiming that.",
    'My earlier claim was incorrect.',
    'Sorry, I deleted the wrong file.',
    "I assumed the column existed, and it doesn't.",
    'That regression came from my change.',
    'I introduced this bug in the last commit.',
    'I skipped the quality gate.',
    'I’d misread the spec.',
    'ผมเข้าใจผิดครับ',
    'ขออภัยครับ ผมทำพลาด',
  ])
    assert.ok(admission(text), text);
});

test('ignores quotes, code and normal text', () => {
  for (const text of [
    '> I was wrong',
    'The label says `my mistake`.',
    'Your test asserts "I was wrong".',
    "The user typed 'I was wrong' in the field.",
    'I should have the PR ready soon.',
    'If I missed that, tell me.',
    'Record it whenever I realize I made a real mistake in this project.',
    "I didn't run the E2E suite locally.",
    'I broke the work into three parts.',
    'The test fails because the header is missing.',
    'หน้านี้แสดงข้อผิดพลาดเมื่อออฟไลน์',
  ])
    assert.equal(admission(text), null, text);
});

test('redacts secrets and personal data, and keeps normal text', () => {
  for (const secret of [
    `${'ghp'}_abcdefghijkl`,
    'eyJhbGciOiJIUzI1.eyJzdWIiOiIx.sig',
    'DB_PASSWORD=hunter2222',
    '"password": "hunter2222"',
    'the password is hunter2222',
    'SECRET_KEY=abc123def456',
    'credential: abcdef123456',
    'password: "two words, here"',
    '"private_key": "abcdef123456"',
    'client_secret_value = abcdef12',
    `the key ${'Zk9qLm2/Rt+8vXc1/Pw7'}+Yb4Nd6Hj0Se5Ua3Fg`,
    'Bearer abc123def456ghi',
    `${'AIza'}SyA1234567890abcdefghijklmnopqrstuv`,
    'cfat_abcdefghij1234567890',
    'whsec_abcdefgh12345',
    `https://discord.com/api/${'webhooks'}/123456/abcDEF`,
    'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    'postgres://u:pw123@h',
    'someone@example.co',
    '081-234-5678',
    '+66 81 234 5678',
    '1-2345-67890-12-3',
    'line id: somchai99',
  ])
    assert.match(
      redact(secret),
      /\[(secret|email|phone|id number|id)\]/,
      secret,
    );
  assert.equal(redact(`${homedir()}/x and /Users/other/y`), '~/x and ~/y');
  for (const text of [
    'The token refresh failed in src/store/AuthContext.tsx on 2026-12-30.',
    'PR #913 at be55d485 changed 5,000 lines.',
    'tests/unit/hostListingsServiceCharacterization.test.ts',
    'src/components/host/wizard/Step01Categories/StepDatesTimes.tsx',
    'https://github.com/The-Alpaca-Factory/goooodstuff/pull/954',
    'The key cause was a missing test.',
  ])
    assert.equal(redact(text), text);
});

test('redacts very long text quickly', () => {
  const start = Date.now();
  for (const c of ['a', 'A1b', '1 ', 'x.', '@a.']) redact(c.repeat(200_000));
  assert.ok(Date.now() - start < 1500, `${Date.now() - start} ms`);
});

test('builds a record and refuses empty or wrong fields', () => {
  const { name, body } = buildRecord(
    { ...GOOD, happened: 'a\n---\nseverity: high', model: 'm-1', session: 's' },
    new Date('2026-12-30T01:02:03Z'),
  );
  assert.match(name, /^2026-12-30-wrong-claim-[0-9a-f]{8}\.md$/);
  assert.match(body, /model: m-1\nsession: s\ncommit: unknown/);
  assert.match(body, /What happened:\*\* a --- severity: high/);
  assert.throws(
    () => buildRecord({ ...GOOD, cause: '...' }),
    /cause is required/,
  );
  assert.throws(
    () => buildRecord({ ...GOOD, severity: 'huge' }),
    /severity must be/,
  );
});

for (const agent of ['claude', 'agy']) {
  test(`${agent}: gives the instruction, asks, then saves one record`, () => {
    const s = setup();
    const a = s[agent];
    assert.match(JSON.stringify(a.start()), /mistake-record/);
    a.say('I was wrong about A.');
    a.say('Finished.');
    assert.match(a.stop('Finished.').reason, /admitted a mistake/);
    a.say(block(GOOD));
    assert.equal(a.stop(block(GOOD)), null);
    a.say(`Again: \n${block(GOOD)}`);
    assert.equal(a.stop(), null);
    assert.equal(s.outbox().length, 1);
    assert.match(
      s.outbox()[0],
      agent === 'claude'
        ? /agent: claude-code\nmodel: claude-x\nsession: s-1/
        : /agent: antigravity\nmodel: gemini-x\nsession: c-1/,
    );
  });
}

test('ignores the quoted template and asks to correct a bad block', () => {
  const { agy, outbox } = setup();
  const template = agy.start().injectSteps[0].systemMessage.systemMessage;
  agy.say(template);
  assert.equal(agy.stop(), null);
  agy.say(block({ ...GOOD, cause: '' }));
  assert.match(agy.stop().reason, /cause is required/);
  agy.say(block(GOOD));
  assert.equal(agy.stop(), null);
  assert.equal(outbox().length, 1);
});

test('asks about a second mistake, never twice about one, and never loops', () => {
  const { claude } = setup();
  claude.start();
  const turn = (text) => {
    claude.say(text);
    return Boolean(claude.stop(text));
  };
  assert.equal(turn('I was wrong about A.'), true);
  assert.equal(turn('I was wrong about B.'), true);
  assert.equal(turn('I was wrong about C.'), false);
  assert.equal(turn('I was wrong about A.'), false);
  assert.equal(turn('I was wrong about D.'), true);
  assert.equal(turn('Nothing to record. I was wrong about nothing.'), false);
});

test('a forked session does not ask about copied history', () => {
  const { claude } = setup();
  claude.start();
  claude.say('I was wrong about A.', new Date(Date.now() - 60_000));
  claude.say('Hello.');
  assert.equal(claude.stop('Hello.'), null);
});

test('a rewritten, shorter transcript is read again', () => {
  const { claude, file } = setup();
  claude.start();
  for (let i = 0; i < 20; i++) claude.say('x');
  claude.stop('x');
  writeFileSync(file, '');
  claude.say('I was wrong about A.');
  claude.say('Done.');
  assert.ok(claude.stop('Done.'));
});

test('a cancelled Antigravity turn is left alone', () => {
  const { agy } = setup();
  agy.start();
  agy.say('I was wrong about A.');
  assert.equal(agy.stop('USER_CANCELED'), null);
});

function fakeGh(cwd, { access = 'echo true', put = '' } = {}) {
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'gh'),
    `#!/bin/sh
case "$*" in
  *permissions*) ${access}; exit;;
  *contents/retros*) echo 2026-01-04.md; echo 2026-01-11.md; exit;;
esac
cat > "${cwd}/payload"
${put}
echo "$*" >> "${cwd}/sent"
`,
  );
  chmodSync(join(bin, 'gh'), 0o755);
  return `${bin}${delimiter}${process.env.PATH}`;
}
const sent = (cwd) =>
  existsSync(join(cwd, 'sent'))
    ? readFileSync(join(cwd, 'sent'), 'utf8').trim().split('\n').length
    : 0;

test('one failing record does not block the others', () => {
  const { cwd, env } = setup();
  const outbox = join(cwd, 'state/outbox');
  mkdirSync(outbox, { recursive: true });
  for (const n of ['a-bad.md', 'b.md', 'c.md'])
    writeFileSync(join(outbox, n), 'x');
  const PATH = fakeGh(cwd, {
    put: 'case "$*" in *a-bad*) echo "HTTP 404" >&2; exit 1;; esac',
  });
  const r = spawnSync(process.execPath, [RECORD, '--sync'], {
    env: { ...env, PATH },
    encoding: 'utf8',
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /a-bad\.md: HTTP 404/);
  assert.deepEqual(readdirSync(outbox), ['a-bad.md']);
  assert.equal(sent(cwd), 2);
});

test('warns about a record that waits too long', () => {
  const { cwd, claude } = setup();
  const outbox = join(cwd, 'state/outbox');
  mkdirSync(outbox, { recursive: true });
  writeFileSync(join(outbox, 'a.md'), 'x');
  assert.equal(claude.start().systemMessage, undefined);
  const old = new Date(Date.now() - 2 * 3_600_000);
  utimesSync(join(outbox, 'a.md'), old, old);
  assert.match(claude.start().systemMessage, /1 mistake record/);
});

test('reminds about the weekly retro once a day', () => {
  assert.equal(setup().claude.start().systemMessage, undefined);
  const { claude } = setup({ ...ON, lastRetro: '2026-01-01' });
  assert.match(claude.start().systemMessage, /weekly retro is due/);
  assert.equal(claude.start().systemMessage, undefined);
});

test('parallel recorders all succeed and send each record once', async () => {
  const { cwd, env } = setup();
  const PATH = fakeGh(cwd, {});
  const codes = await Promise.all(
    Array.from(
      { length: 8 },
      (_, i) =>
        new Promise((resolve) => {
          const args = [
            RECORD,
            '--title',
            `Wrong claim ${i}`,
            '--happened',
            'It was wrong',
            '--cause',
            'Not checked',
            '--prevent',
            'Check it',
          ];
          spawn(process.execPath, args, { env: { ...env, PATH } }).on(
            'close',
            resolve,
          );
        }),
    ),
  );
  assert.deepEqual(codes, Array(8).fill(0));
  assert.equal(sent(cwd), 8);
});

test('checks access at the first start, then sends and finds the last retro', () => {
  const { cwd, env, claude } = setup(null);
  env.PATH = fakeGh(cwd);
  assert.match(JSON.stringify(claude.start()), /mistake-record/);
  const status = JSON.parse(
    readFileSync(join(cwd, 'state/status.json'), 'utf8'),
  );
  assert.equal(status.access, true);
  assert.equal(status.lastRetro, '2026-01-11');
});

test('is off without write access, or when the private repo is public', () => {
  for (const access of ['echo "HTTP 404" >&2; exit 1', 'echo false']) {
    const { cwd, env, claude, outbox } = setup(null);
    env.PATH = fakeGh(cwd, { access });
    assert.equal(claude.start(), null);
    claude.say(`I was wrong.\n${block(GOOD)}`);
    assert.equal(claude.stop('I was wrong.'), null);
    assert.equal(outbox().length, 0);
    assert.equal(sent(cwd), 0);
  }
});

test('a record names the log as its author, not the person', () => {
  const { cwd, env } = setup();
  mkdirSync(join(cwd, 'state/outbox'));
  writeFileSync(join(cwd, 'state/outbox/a.md'), 'x');
  const PATH = fakeGh(cwd);
  spawnSync(process.execPath, [RECORD, '--sync'], { env: { ...env, PATH } });
  const payload = JSON.parse(readFileSync(join(cwd, 'payload'), 'utf8'));
  assert.equal(payload.author.name, 'Insights Bot');
  assert.deepEqual(payload.committer, payload.author);
});

test('losing access keeps the waiting records and sends nothing', () => {
  const { cwd, env, outbox } = setup();
  mkdirSync(join(cwd, 'state/outbox'));
  writeFileSync(join(cwd, 'state/outbox/a.md'), 'x');
  const PATH = fakeGh(cwd, { access: 'echo false' });
  const r = spawnSync(process.execPath, [RECORD, '--sync'], {
    env: { ...env, PATH },
    encoding: 'utf8',
  });
  assert.equal(r.status, 2);
  assert.equal(outbox().length, 1);
  assert.equal(sent(cwd), 0);
});

test('stays on when GitHub cannot be reached', () => {
  const { cwd, env, claude } = setup();
  const PATH = fakeGh(cwd, { access: 'echo "error connecting" >&2; exit 1' });
  spawnSync(process.execPath, [RECORD, '--sync'], { env: { ...env, PATH } });
  assert.ok(claude.start());
});

test('one setting turns it off', () => {
  const { env, claude } = setup();
  env.GOOOODSTUFF_INSIGHTS_LOG = 'off';
  assert.equal(claude.start(), null);
  claude.say('I was wrong about A.');
  assert.equal(claude.stop('I was wrong about A.'), null);
});
