import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const DAY = 86_400_000;
const FIX_WINDOW_DAYS = 2;
const PR_LIMIT = 1000;
const RUN_LIMIT = 1000;
const CODE = /^(src|worker|shared|sw|supabase|tests\/e2e)\//;

export interface PullRequest {
  number: number;
  title: string;
  body: string;
  createdAt: string;
  mergedAt: string;
  files: { path: string }[];
  changedFiles: number;
}

export interface Run {
  branch: string;
  conclusion: string | null;
}

export interface Rate {
  hits: number;
  total: number;
}

const type = (pr: PullRequest) => /^[a-z]+/.exec(pr.title)?.[0] ?? '';
const isFix = (pr: PullRequest) => type(pr) === 'fix';
const codeFiles = (pr: PullRequest) =>
  pr.files.map((file) => file.path).filter((path) => CODE.test(path));

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function periods(prs: PullRequest[], now: Date, weeks: number) {
  return Array.from({ length: weeks }, (_, i) => {
    const end = now.getTime() - (weeks - 1 - i) * 7 * DAY;
    const merged = prs.filter((pr) => {
      const at = Date.parse(pr.mergedAt);
      return at > end - 7 * DAY && at <= end;
    });
    const minutes = median(
      merged.map(
        (pr) => (Date.parse(pr.mergedAt) - Date.parse(pr.createdAt)) / 60_000,
      ),
    );
    return {
      end: new Date(end),
      merged: merged.length,
      fixes: merged.filter(isFix).length,
      fixAfter: fixAfterRate(merged, prs, now),
      minutesToMerge: minutes === null ? null : Math.round(minutes),
    };
  });
}

// A proxy: two unrelated changes to a busy file also count. Read its trend, not its level.
export function fixAfterRate(
  changes: PullRequest[],
  all: PullRequest[],
  now: Date,
): Rate {
  const fixes = all.filter(isFix).map((pr) => ({
    at: Date.parse(pr.mergedAt),
    files: codeFiles(pr),
  }));
  const rate = { hits: 0, total: 0 };
  for (const pr of changes) {
    const files = new Set(codeFiles(pr));
    const at = Date.parse(pr.mergedAt);
    const windowEnd = at + FIX_WINDOW_DAYS * DAY;
    if (!['feat', 'refactor', 'perf'].includes(type(pr)) || files.size === 0) {
      continue;
    }
    // A recent change has not had its full window yet.
    if (windowEnd > now.getTime()) continue;
    rate.total++;
    if (
      fixes.some(
        (fix) =>
          fix.at > at &&
          fix.at < windowEnd &&
          fix.files.some((path) => files.has(path)),
      )
    ) {
      rate.hits++;
    }
  }
  return rate;
}

export function failedBranches(runs: Run[]): Rate {
  const failed = new Map<string, boolean>();
  for (const { branch, conclusion } of runs) {
    if (conclusion !== 'success' && conclusion !== 'failure') continue;
    failed.set(
      branch,
      (failed.get(branch) ?? false) || conclusion === 'failure',
    );
  }
  return {
    hits: [...failed.values()].filter(Boolean).length,
    total: failed.size,
  };
}

export function mostFixedFiles(prs: PullRequest[], limit = 8) {
  const counts = new Map<string, number>();
  for (const path of prs.filter(isFix).flatMap(codeFiles)) {
    counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

// Only a number or "unknown" is read, so text in a pull request cannot reach the agent.
export function causes(prs: PullRequest[]) {
  const linked = new Map<number, number[]>();
  const result = { linked, unknown: 0, missing: 0 };
  for (const pr of prs.filter(isFix)) {
    const body = pr.body.replace(/<!--[\s\S]*?-->/g, '');
    const cause = /^\s*Caused by:\s*(?:#(\d+)|(unknown))\b/im.exec(body);
    if (!cause) result.missing++;
    else if (cause[2]) result.unknown++;
    else {
      const source = Number(cause[1]);
      linked.set(source, [...(linked.get(source) ?? []), pr.number]);
    }
  }
  return result;
}

const share = ({ hits, total }: Rate) =>
  total === 0
    ? 'no data'
    : `${hits} of ${total} (${Math.round((100 * hits) / total)}%)`;

// GitHub lists at most 100 files for each pull request.
export function cutFileLists(prs: PullRequest[]): number[] {
  return prs
    .filter((pr) => pr.files.length < pr.changedFiles)
    .map((pr) => pr.number);
}

export interface Signals {
  now: Date;
  weeks: number;
  prs: PullRequest[];
  runs: { gate: Run[]; e2e: Run[]; description: Run[]; deploy: Run[] };
  agentsWords: number;
  warnings: string[];
}

export function report(signals: Signals): string {
  const { now, weeks, prs, runs, agentsWords, warnings } = signals;
  const start = new Date(now.getTime() - weeks * 7 * DAY);
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const deploys = runs.deploy.filter(
    ({ conclusion }) => conclusion === 'success' || conclusion === 'failure',
  );
  const { linked, unknown, missing } = causes(prs);
  const repeat = [...linked].sort((a, b) => b[1].length - a[1].length);
  const fixed = mostFixedFiles(prs);

  return [
    `# Retro signals, ${day(start)} to ${day(now)}`,
    '',
    ...warnings.flatMap((warning) => [`> Incomplete: ${warning}`, '']),
    '| 7 days to | Merged | `fix` share | Fixed within 2 days | Median minutes to merge |',
    '| --- | --- | --- | --- | --- |',
    ...periods(prs, now, weeks).map(
      (p) =>
        `| ${day(p.end)} | ${p.merged} | ${share({ hits: p.fixes, total: p.merged })} | ${share(p.fixAfter)} | ${p.minutesToMerge ?? 'no data'} |`,
    ),
    '',
    '| Whole period | Value |',
    '| --- | --- |',
    `| Changes fixed within 2 days | ${share(fixAfterRate(prs, prs, now))} |`,
    `| Branches with a failed gate | ${share(failedBranches(runs.gate))} |`,
    `| Branches with a failed E2E run | ${share(failedBranches(runs.e2e))} |`,
    `| Branches with a failed description check | ${share(failedBranches(runs.description))} |`,
    `| Failed dev deploys | ${share({ hits: deploys.filter((run) => run.conclusion === 'failure').length, total: deploys.length })} |`,
    `| Words in AGENTS.md | ${agentsWords} |`,
    '',
    '## Files in the most fixes',
    '',
    ...(fixed.length === 0
      ? ['None in two or more.']
      : fixed.map(([path, count]) => `- ${count}: \`${path}\``)),
    '',
    '## Named causes',
    '',
    ...repeat.map(
      ([source, fixes]) =>
        `- #${source} caused ${fixes.map((n) => `#${n}`).join(', ')}`,
    ),
    `- Unknown: ${unknown}. No \`Caused by:\` line: ${missing}.`,
    '',
  ].join('\n');
}

const run = promisify(execFile);

async function gh(args: string[]): Promise<string> {
  const { stdout } = await run('gh', args, {
    maxBuffer: 256 * 1024 * 1024,
    timeout: 90_000,
  });
  return stdout;
}

async function fetchRuns(
  workflow: string,
  since: string,
  filter: string,
  warnings: string[],
): Promise<Run[]> {
  const page = async (number: number) =>
    JSON.parse(
      await gh([
        'api',
        `repos/{owner}/{repo}/actions/workflows/${workflow}/runs?per_page=100&page=${number}&created=%3E%3D${since}${filter}`,
        '--jq',
        '{total: .total_count, runs: [.workflow_runs[] | {branch: .head_branch, conclusion}]}',
      ]),
    ) as { total: number; runs: Run[] };
  const first = await page(1);
  // GitHub returns at most 1,000 runs for a filtered list.
  if (first.total > RUN_LIMIT) {
    warnings.push(
      `${workflow} has ${first.total} runs, and only the newest ${RUN_LIMIT} are counted. Use fewer weeks.`,
    );
  }
  const pages = Math.ceil(Math.min(first.total, RUN_LIMIT) / 100);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => page(i + 2)),
  );
  return [first, ...rest].flatMap(({ runs }) => runs);
}

async function main() {
  const { values } = parseArgs({
    options: { weeks: { type: 'string', default: '4' } },
  });
  const weeks = Number(values.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) {
    throw new Error('--weeks must be a whole number from 1 to 12.');
  }
  const now = new Date();
  const since = new Date(now.getTime() - weeks * 7 * DAY)
    .toISOString()
    .replace(/\.\d+Z$/, 'Z');
  const warnings: string[] = [];
  const onPullRequest = '&event=pull_request';
  const [prs, gate, e2e, description, deploy] = await Promise.all([
    gh([
      'pr',
      'list',
      '--state=merged',
      `--search=merged:>=${since}`,
      `--limit=${PR_LIMIT}`,
      '--json=number,title,body,createdAt,mergedAt,files,changedFiles',
    ]).then((json) => JSON.parse(json) as PullRequest[]),
    fetchRuns('quality-gate.yml', since, onPullRequest, warnings),
    fetchRuns('e2e.yml', since, onPullRequest, warnings),
    fetchRuns('pr-description.yml', since, onPullRequest, warnings),
    fetchRuns('deploy-dev.yml', since, '', warnings),
  ]);
  if (prs.length >= PR_LIMIT) {
    warnings.push(
      `only ${PR_LIMIT} merged pull requests are counted. Use fewer weeks.`,
    );
  }
  const cut = cutFileLists(prs);
  if (cut.length > 0) {
    warnings.push(
      `GitHub lists only 100 files for ${cut.map((n) => `#${n}`).join(', ')}, so some fixes to their other files are missed.`,
    );
  }
  const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');
  console.log(
    report({
      now,
      weeks,
      prs,
      runs: { gate, e2e, description, deploy },
      agentsWords: agents.split(/\s+/).filter(Boolean).length,
      warnings,
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
