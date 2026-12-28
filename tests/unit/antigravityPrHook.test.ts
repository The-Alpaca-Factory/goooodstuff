import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const GOOD_BODY = `Closes #12

## Summary

Renames the title.

## Changes and evidence

| Change | Evidence |
| ------ | -------- |
| Rename the title | \`bun run build\` exits with 0 |

## How to test

1. Open the menu.

## Quality gate

- [x] \`bun run build\` passes.

## Checklist

- [x] This PR links an issue.
`;

let dir: string;

function runHook(input: string): { decision?: string; reason?: string } {
  const result = spawnSync('node', ['./scripts/check-pr-create.mjs'], {
    cwd: resolve('.agents'),
    input,
    encoding: 'utf8',
  });
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout);
}

function runCommand(CommandLine: string) {
  return runHook(
    JSON.stringify({
      toolCall: { name: 'run_command', args: { CommandLine } },
      cwd: dir,
    }),
  );
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'pr-hook-'));
  writeFileSync(join(dir, 'good.md'), GOOD_BODY);
  writeFileSync(
    join(dir, 'no-issue.md'),
    GOOD_BODY.replace('Closes #12', '<!-- Closes #12 -->'),
  );
  writeFileSync(join(dir, 'unticked.md'), GOOD_BODY.replace('[x]', '[ ]'));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('Antigravity gh pr create hook', () => {
  it.each([
    'bun run test',
    'gh pr view 1',
    'gh pr create --help',
    'git commit -m "docs: explain gh pr create"',
    'gh pr create --title x --body-file good.md',
    'gh pr create --body-file="good.md"',
    'git push && gh pr create -F good.md',
  ])('lets this run: %s', (command) => {
    expect(runCommand(command)).toEqual({});
  });

  it.each([
    ['gh pr create --title x --body "One line"', 'needs --body-file'],
    ['gh pr create --fill', 'needs --body-file'],
    ['git push && gh pr new --body x', 'needs --body-file'],
    ['GH_DEBUG=1 rtk gh -R a/b pr create --body x', 'needs --body-file'],
    ['gh pr create -F missing.md', 'cannot be read'],
    ['gh pr create -F "$TMP/good.md"', 'cannot be read'],
    ['gh pr create -F no-issue.md', 'No linked issue'],
    ['gh pr create -F unticked.md', 'this box is not ticked'],
  ])('denies this: %s', (command, reason) => {
    const output = runCommand(command);
    expect(output.decision).toBe('deny');
    expect(output.reason).toContain(reason);
  });

  it('denies when the event cannot be read, because a crash would let the command run', () => {
    expect(runHook('not json').decision).toBe('deny');
  });
});
