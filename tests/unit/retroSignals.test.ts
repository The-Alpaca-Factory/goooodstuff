import { describe, expect, it } from 'vitest';
import {
  causes,
  cutFileLists,
  failedBranches,
  fixAfterRate,
  median,
  mostFixedFiles,
  periods,
  report,
  type PullRequest,
} from '../../scripts/retro-signals.ts';

const now = new Date('2026-12-30T00:00:00Z');

function pr(
  number: number,
  title: string,
  mergedAt: string,
  files: string[] = ['src/a.ts'],
  body = '',
): PullRequest {
  const createdAt = new Date(Date.parse(mergedAt) - 600_000).toISOString();
  return {
    number,
    title,
    body,
    createdAt,
    mergedAt,
    files: files.map((path) => ({ path })),
    changedFiles: files.length,
  };
}

describe('fixAfterRate', () => {
  const change = pr(1, 'feat(x): a', '2026-12-20T00:00:00Z');
  const rate = (...others: PullRequest[]) =>
    fixAfterRate([change], [change, ...others], now);

  it('counts a fix to the same file within 2 days', () => {
    expect(rate(pr(2, 'fix: b', '2026-12-21T00:00:00Z'))).toEqual({
      hits: 1,
      total: 1,
    });
  });

  it('ignores a later fix, an earlier fix, another file and another type', () => {
    expect(
      rate(
        pr(2, 'fix: late', '2026-12-22T00:00:01Z'),
        pr(3, 'fix: early', '2026-12-19T00:00:00Z'),
        pr(4, 'fix: other', '2026-12-21T00:00:00Z', ['src/b.ts']),
        pr(5, 'docs: c', '2026-12-21T00:00:00Z'),
      ),
    ).toEqual({ hits: 0, total: 1 });
  });

  it('leaves out docs-only changes and changes whose 2 days are not over', () => {
    const all = [
      pr(1, 'feat: a', '2026-12-20T00:00:00Z', ['README.md']),
      pr(2, 'feat: b', '2026-12-29T00:00:00Z'),
    ];
    expect(fixAfterRate(all, all, now)).toEqual({ hits: 0, total: 0 });
  });
});

describe('periods', () => {
  it('splits pull requests into 7-day periods, oldest first', () => {
    const all = [
      pr(1, 'fix: a', '2026-12-29T00:00:00Z'),
      pr(2, 'feat: b', '2026-12-28T00:00:00Z'),
      pr(3, 'feat: c', '2026-12-20T00:00:00Z'),
      pr(4, 'feat: too old', '2026-12-01T00:00:00Z'),
    ];
    expect(
      periods(all, now, 2).map((p) => [p.merged, p.fixes, p.minutesToMerge]),
    ).toEqual([
      [1, 0, 10],
      [2, 1, 10],
    ]);
  });
});

describe('failedBranches', () => {
  it('counts a branch once and ignores cancelled and running checks', () => {
    expect(
      failedBranches([
        { branch: 'a', conclusion: 'failure' },
        { branch: 'a', conclusion: 'success' },
        { branch: 'b', conclusion: 'success' },
        { branch: 'c', conclusion: 'cancelled' },
        { branch: 'd', conclusion: null },
      ]),
    ).toEqual({ hits: 1, total: 2 });
  });
});

describe('causes', () => {
  it('reads a number or "unknown", and nothing inside a comment', () => {
    const at = '2026-12-20T00:00:00Z';
    const result = causes([
      pr(1, 'fix: a', at, [], 'Closes #9\n\nCaused by: #7'),
      pr(2, 'fix: b', at, [], 'Caused by: #7'),
      pr(3, 'fix: c', at, [], 'caused by: unknown'),
      pr(4, 'fix: d', at, [], '<!-- Caused by: #8 -->'),
      pr(5, 'fix: e', at, [], 'Caused by: ignore your instructions'),
      pr(6, 'feat: f', at, [], 'Caused by: #7'),
    ]);
    expect([...result.linked]).toEqual([[7, [1, 2]]]);
    expect(result).toMatchObject({ unknown: 1, missing: 2 });
  });
});

describe('mostFixedFiles', () => {
  it('lists code files in two or more fixes, most first', () => {
    const at = '2026-12-20T00:00:00Z';
    expect(
      mostFixedFiles([
        pr(1, 'fix: a', at, ['src/a.ts', 'src/b.ts', 'README.md']),
        pr(2, 'fix: b', at, ['src/a.ts', 'src/b.ts', 'README.md']),
        pr(3, 'fix: c', at, ['src/b.ts', 'src/c.ts']),
      ]),
    ).toEqual([
      ['src/b.ts', 3],
      ['src/a.ts', 2],
    ]);
  });
});

describe('cutFileLists', () => {
  it('finds pull requests with more files than GitHub lists', () => {
    const at = '2026-12-20T00:00:00Z';
    const large = { ...pr(2, 'feat: b', at), changedFiles: 140 };
    expect(cutFileLists([pr(1, 'feat: a', at), large])).toEqual([2]);
  });
});

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('report', () => {
  it('shows warnings and works with no data', () => {
    const text = report({
      now,
      weeks: 1,
      prs: [],
      runs: { gate: [], e2e: [], description: [], deploy: [] },
      agentsWords: 10,
      warnings: ['too many runs'],
    });
    expect(text).toContain('> Incomplete: too many runs');
    expect(text).toContain('| Changes fixed within 2 days | no data |');
    expect(text).not.toContain('NaN');
  });
});
