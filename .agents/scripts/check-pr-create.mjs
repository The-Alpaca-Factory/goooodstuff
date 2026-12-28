import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// Matches gh only where a command starts, so a commit message that mentions it still runs.
const CREATE =
  /(?:^|[\n;&|(])\s*(?:\w+=\S*\s+)*(?:(?:rtk|command|env)\s+)*(?:\S*\/)?gh\s(?:[^\n;&|]*\s)?pr\s+(?:create|new)\b(?![^\n;&|]*\s--help\b)/;
const BODY_FILE =
  /(?:--body-file(?:=|\s+)|(?:^|\s)-F\s*)("[^"]+"|'[^']+'|[^\s;&|]+)/;
const ISSUE = /(close[sd]?|fix(e[sd])?|resolve[sd]?|refs?) #[0-9]+/i;
const HOW =
  'Copy .github/pull_request_template.md to a file outside the repo, fill in every section, then run gh pr create with --body-file and the literal absolute path of that file. Write the file in an earlier, separate command.';

function check(event) {
  if (event.toolCall?.name !== 'run_command') return null;
  const command = String(event.toolCall.args?.CommandLine ?? '');
  const start = command.search(CREATE);
  if (start === -1) return null;

  const match = BODY_FILE.exec(command.slice(start));
  if (!match) return `gh pr create needs --body-file. ${HOW}`;
  const file = match[1].replace(/^["']|["']$/g, '');
  let body;
  try {
    body = readFileSync(resolve(event.cwd || ROOT, file), 'utf8');
  } catch {
    return `The body file "${file}" cannot be read. ${HOW}`;
  }

  const problems = [];
  if (!ISSUE.test(body.replace(/<!--[\s\S]*?-->/g, ''))) {
    problems.push(
      '- No linked issue. Add "Closes #<number>" or "Refs #<number>" with a real issue. If none exists, ask the user; do not invent a number.',
    );
  }
  const result = spawnSync(
    process.execPath,
    ['.github/scripts/check-pr-evidence.mjs'],
    {
      cwd: ROOT,
      env: { ...process.env, PR_BODY: body },
      encoding: 'utf8',
      timeout: 8000,
    },
  );
  if (result.status !== 0)
    problems.push(result.stdout || String(result.error ?? result.stderr));
  if (problems.length === 0) return null;
  return `The pull request body is not ready:\n${problems.join('\n')}\nFix the file truthfully. Tick a box only for what you did. Then run the command again.`;
}

// Antigravity lets the command run when a hook crashes, so every error must become a deny.
let output = {};
try {
  const reason = check(JSON.parse(readFileSync(0, 'utf8')));
  if (reason) output = { decision: 'deny', reason };
} catch (error) {
  output = {
    decision: 'deny',
    reason: `The pull request hook failed: ${error.message}`,
  };
}
console.log(JSON.stringify(output));
