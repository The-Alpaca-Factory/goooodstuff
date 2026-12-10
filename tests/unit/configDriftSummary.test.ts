import { describe, expect, it } from 'vitest';
import { summarizeConfigDiff } from '../../scripts/config-drift-summary.ts';

function report(changes: unknown[]) {
  return JSON.stringify({ changes, counts: { total: changes.length } });
}

describe('summarizeConfigDiff', () => {
  it('reports no differences without a warning', () => {
    const summary = summarizeConfigDiff(report([]), 0);
    expect(summary.markdown).toContain('No config differences found.');
    expect(summary.warning).toBeUndefined();
  });

  it('lists each difference and warns', () => {
    const summary = summarizeConfigDiff(
      report([
        {
          path: ['auth', 'email', 'template', 'confirmation', 'subject'],
          class: 'update',
          local: 'Confirm your email',
          remote: 'Test | subject',
        },
      ]),
      2,
    );
    expect(summary.markdown).toContain(
      '| `auth.email.template.confirmation.subject` | update | `Confirm your email` | `Test \\| subject` |',
    );
    expect(summary.warning).toContain('1 config difference(s)');
  });

  it('hides values of SMTP settings and credentials', () => {
    const summary = summarizeConfigDiff(
      report([
        {
          path: ['auth', 'email', 'smtp', 'admin_email'],
          class: 'update',
          local: 'a@example.com',
          remote: 'b@example.com',
        },
        {
          path: ['auth', 'external', 'google', 'client_id'],
          class: 'update',
          local: 'local-id',
          remote: 'remote-id',
        },
        {
          path: ['auth', 'external', 'github'],
          class: 'remote_only',
          remote: { enabled: true, client_id: 'gh-id', secret: 'gh-secret' },
        },
        {
          path: ['auth', 'hook', 'send_email', 'secrets'],
          class: 'update',
          local: 'v1,whsec_local',
          remote: 'v1,whsec_remote',
        },
        {
          path: ['auth', 'rate_limit', 'email_sent'],
          class: 'update',
          local: 30,
          remote: 2,
        },
      ]),
      2,
    );
    expect(summary.markdown).not.toMatch(
      /example\.com|local-id|remote-id|gh-|whsec/,
    );
    expect(summary.markdown).toContain(
      '| `auth.rate_limit.email_sent` | update | `30` | `2` |',
    );
  });

  it('warns without values when the diff command fails', () => {
    const summary = summarizeConfigDiff('Unauthorized', 1);
    expect(summary.warning).toBe(
      'supabase config diff failed (exit code 1). The config drift check did not run.',
    );
    expect(summary.markdown).not.toContain('Unauthorized');
  });

  it('includes the CLI error so a failed check can be fixed', () => {
    const summary = summarizeConfigDiff(
      JSON.stringify({
        _tag: 'Error',
        error: {
          code: 'ConfigDiffReadStatusError',
          message: 'Authentication failed.',
        },
      }),
      1,
    );
    expect(summary.warning).toBe(
      'supabase config diff failed (exit code 1). ConfigDiffReadStatusError: Authentication failed. The config drift check did not run.',
    );
  });
});
