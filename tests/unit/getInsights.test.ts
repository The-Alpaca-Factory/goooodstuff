import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

const SCRIPT = resolve('.agents/scripts/get-insights.mjs');
let root: string;
let source: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    { cwd, stdio: 'pipe' },
  );

function add(path: string) {
  mkdirSync(join(source, path, '..'), { recursive: true });
  writeFileSync(join(source, path), 'x');
  git(source, 'add', '-A');
  git(source, 'commit', '-qm', 'add');
}

const run = (url = source) =>
  spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    env: {
      ...process.env,
      INSIGHTS_STATE_DIR: join(root, 'state'),
      INSIGHTS_URL: url,
    },
  });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'insights-'));
  source = join(root, 'source');
  mkdirSync(source);
  git(source, 'init', '-q');
  add('interviews/a.md');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('gets the records on a computer that never had them', () => {
  const result = run();
  expect(result.status).toBe(0);
  const [folder, counts] = result.stdout.trim().split('\n');
  expect(existsSync(join(folder, 'interviews/a.md'))).toBe(true);
  expect(counts).toBe('interviews: 1, findings: 0, mistakes: 0, retros: 0');
});

test('updates the records on the next run', () => {
  run();
  add('findings/b.md');
  expect(run().stdout).toContain('findings: 1');
});

test('says so in one line when the account has no access', () => {
  const result = run(join(root, 'missing'));
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr.trim().split('\n')).toHaveLength(1);
  expect(result.stderr).toMatch(/^No private records on this computer/);
});

test('keeps the old records, with a warning, when it cannot update', () => {
  run();
  rmSync(source, { recursive: true });
  const result = run();
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('interviews: 1');
  expect(result.stderr).toMatch(/^Not updated/);
});
