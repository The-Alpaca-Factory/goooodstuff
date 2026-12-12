import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MAX_ITEMS = 5;
const MAX_TITLE = 120;

export function plainTitle(subject: string): string {
  const title = subject
    .replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, '')
    .replace(/\s*\(#\d+\)$/, '')
    .trim();
  const short =
    title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

function rank(subject: string): number {
  if (/^feat\b/i.test(subject)) return 0;
  if (/^fix\b/i.test(subject)) return 1;
  return 2;
}

function bulletList(titles: string[], more: (n: number) => string): string[] {
  const lines = titles.slice(0, MAX_ITEMS).map((title) => `- ${title}`);
  const hidden = titles.length - MAX_ITEMS;
  if (hidden > 0) lines.push(more(hidden));
  return lines.length > 0 ? ['', ...lines] : [];
}

export function releaseMessage(
  tag: string,
  appUrl: string,
  subjects: string[],
): string {
  const titles = [...subjects]
    .sort((a, b) => rank(a) - rank(b))
    .map(plainTitle);
  return [
    `🚀 **Goooodstuff ${tag} is live**`,
    ...bulletList(titles, (n) => `+${n} smaller change${n === 1 ? '' : 's'}`),
    '',
    appUrl,
  ].join('\n');
}

export function milestoneMessage(title: string, issueTitles: string[]): string {
  return [
    `✅ **${title}** is finished and will go out in the next release`,
    ...bulletList(issueTitles.map(plainTitle), (n) => `+${n} more`),
  ].join('\n');
}

export async function postToDiscord(
  webhookUrl: string,
  content: string,
  doFetch: typeof fetch = fetch,
): Promise<void> {
  const response = await doFetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Titles come from contributors, so they must never ping @everyone or a role.
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  // The webhook URL is a secret, so the error names only the status.
  if (!response.ok) throw new Error(`Discord returned ${response.status}`);
}

function run(command: string, args: string[]): string {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function releaseSubjects(tag: string): string[] {
  let range = tag;
  try {
    const previous = run('git', [
      'describe',
      '--tags',
      '--abbrev=0',
      '--match',
      'v*',
      `${tag}^`,
    ]);
    range = `${previous}..${tag}`;
  } catch {
    console.log(`No v* tag before ${tag}: listing every commit up to it`);
  }
  const log = run('git', ['log', '--no-merges', '--format=%s', range]);
  return log ? log.split('\n') : [];
}

function milestoneIssues(
  repo: string,
  number: string,
): {
  title: string;
  issues: string[];
} {
  const title = run('gh', [
    'api',
    `repos/${repo}/milestones/${number}`,
    '--jq',
    '.title',
  ]);
  const issues = run('gh', [
    'api',
    '--paginate',
    `repos/${repo}/issues?milestone=${number}&state=closed&per_page=100`,
    '--jq',
    '.[] | select(.pull_request == null and .state_reason == "completed") | .title',
  ]);
  return { title, issues: issues ? issues.split('\n') : [] };
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main(): Promise<void> {
  const kind = process.argv[2];
  let content: string;
  if (kind === 'release') {
    const tag = required('TAG');
    content = releaseMessage(tag, required('APP_URL'), releaseSubjects(tag));
  } else if (kind === 'milestone') {
    const { title, issues } = milestoneIssues(
      required('REPO'),
      required('MILESTONE'),
    );
    content = milestoneMessage(title, issues);
  } else {
    throw new Error(`Unknown kind: ${kind ?? '(none)'}`);
  }

  console.log(content);
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (process.env.DRY_RUN === 'true') {
    console.log('Dry run: not posted');
  } else if (!webhookUrl) {
    console.log('DISCORD_WEBHOOK_URL is not set: not posted');
  } else {
    // A reusable workflow job cannot use continue-on-error, so a failed post warns instead of failing a good deploy.
    try {
      await postToDiscord(webhookUrl, content);
      console.log('Posted to Discord');
    } catch (error) {
      console.log(
        `::warning::Not posted: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(`::error::${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
