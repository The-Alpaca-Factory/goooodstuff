import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type ConfigChange = {
  path: string[];
  class: string;
  local?: unknown;
  remote?: unknown;
};

export type ConfigDiffReport = {
  error?: { code?: string; message?: string };
  changes?: ConfigChange[];
  counts?: { total?: number };
};

export type DriftSummary = { markdown: string; warning?: string };

// The repo is public, so job summaries must not show logins, addresses or keys.
const SENSITIVE_KEY =
  /^(smtp|user|admin_email|pass|password|secrets?|.*_secret|client_id|.*_key|.*token|.*_sid|allowed_cidrs.*)$/i;

function isSensitive(change: ConfigChange): boolean {
  // Objects and arrays can nest credentials, e.g. a whole OAuth provider block.
  const nested = [change.local, change.remote].some(
    (value) => typeof value === 'object' && value !== null,
  );
  return nested || change.path.some((segment) => SENSITIVE_KEY.test(segment));
}

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return '_(not set)_';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const cell = text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  return `\`${cell.length > 120 ? `${cell.slice(0, 117)}...` : cell}\``;
}

export function summarizeConfigDiff(
  output: string,
  exitCode: number,
): DriftSummary {
  const heading = '### Supabase config drift (dev)';
  let report: ConfigDiffReport | undefined;
  try {
    report = JSON.parse(output) as ConfigDiffReport;
  } catch {
    report = undefined;
  }

  if (!report || report.error || (exitCode !== 0 && exitCode !== 2)) {
    const reason = report?.error
      ? ` ${report.error.code ?? 'Error'}: ${report.error.message ?? ''}`.trimEnd()
      : '';
    const warning = `supabase config diff failed (exit code ${exitCode}).${reason} The config drift check did not run.`;
    return { markdown: `${heading}\n\n${warning}\n`, warning };
  }

  const changes = report.changes ?? [];
  if (changes.length === 0) {
    return { markdown: `${heading}\n\nNo config differences found.\n` };
  }

  const rows = changes.map((change) => {
    const hidden = isSensitive(change);
    const local = hidden ? '_(hidden)_' : formatValue(change.local);
    const remote = hidden ? '_(hidden)_' : formatValue(change.remote);
    return `| \`${change.path.join('.')}\` | ${change.class} | ${local} | ${remote} |`;
  });
  const warning = `${changes.length} config difference(s) between supabase/config.toml and the hosted dev project. See the job summary.`;
  const markdown = [
    heading,
    '',
    `${changes.length} config difference(s) found. Update \`supabase/config.toml\` to match the dashboard, or revert the dashboard change.`,
    '',
    '| Setting | Change | config.toml | Hosted |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
  return { markdown, warning };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, exitCode] = process.argv.slice(2);
  let output = '';
  try {
    output = readFileSync(file, 'utf8');
  } catch {
    output = '';
  }
  const { markdown, warning } = summarizeConfigDiff(output, Number(exitCode));
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) appendFileSync(summaryFile, markdown);
  else console.log(markdown);
  if (warning) console.log(`::warning::${warning}`);
}
