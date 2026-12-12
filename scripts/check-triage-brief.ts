import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type ReadyLabel = 'ready-for-agent' | 'ready-for-human';

export const BRIEF_HEADING = '## Agent Brief';

const FIELDS = [
  'Category',
  'Summary',
  'Current behavior',
  'Desired behavior',
  'Acceptance criteria',
  'Out of scope',
  'Decisions from grilling',
] as const;

type Field = (typeof FIELDS)[number] | 'Why not an agent';

function stripComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

function fieldValues(brief: string): Map<string, string> {
  const values = new Map<string, string>();
  const pattern = /^\*\*([^*\n]+?):\*\*/gm;
  const matches = [...brief.matchAll(pattern)];
  matches.forEach((match, i) => {
    const start = match.index + match[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : brief.length;
    values.set(match[1].trim().toLowerCase(), brief.slice(start, end).trim());
  });
  return values;
}

export function findBrief(comments: string[]): string | undefined {
  return comments
    .map(stripComments)
    .filter((body) => body.includes(BRIEF_HEADING))
    .at(-1);
}

export function checkTriageBrief(
  brief: string | undefined,
  label: ReadyLabel,
): string[] {
  if (brief === undefined) {
    return [
      `Neither the issue nor its comments contain a \`${BRIEF_HEADING}\` heading.`,
    ];
  }

  const values = fieldValues(stripComments(brief));
  const required: Field[] = [...FIELDS];
  if (label === 'ready-for-human') required.push('Why not an agent');

  const problems: string[] = [];
  for (const field of required) {
    const value = values.get(field.toLowerCase());
    if (!value) {
      problems.push(`**${field}:** is missing or empty.`);
    } else if (
      field === 'Acceptance criteria' &&
      !/^\s*- \[[ x]\] \S/im.test(value)
    ) {
      problems.push(
        '**Acceptance criteria:** needs at least one `- [ ]` item.',
      );
    } else if (
      field === 'Decisions from grilling' &&
      !/^\s*- \S/m.test(value)
    ) {
      problems.push(
        '**Decisions from grilling:** needs at least one `- ` item.',
      );
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pagesFile, label] = process.argv.slice(2);
  if (label !== 'ready-for-agent' && label !== 'ready-for-human') {
    console.error(`::error::Unknown label: ${label}`);
    process.exit(2);
  }
  // The file is `gh api --paginate --slurp` output: one array of comments per page.
  const pages = JSON.parse(readFileSync(pagesFile, 'utf8')) as {
    body: string | null;
  }[][];
  const texts = [
    process.env.ISSUE_BODY ?? '',
    ...pages.flat().map((comment) => comment.body ?? ''),
  ];
  const problems = checkTriageBrief(findBrief(texts), label);
  for (const problem of problems) console.log(problem);
  if (problems.length > 0) process.exit(1);
}
