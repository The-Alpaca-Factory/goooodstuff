// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hostErrorText } from '../../src/i18n/hostText';
import { PREVIOUS_QR_REASON } from '../../shared/utils/slipCheck';
import { mapSlip2GoResponse } from '../../worker/payments/slip2go';

// A Host reads these from payment_verifications, so each one must have a message
const literals = (file: string, pattern: RegExp) =>
  [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => match[1]);

const CONSTANT =
  /^(?:export )?const \w+(?:_REASON|_QR|_UNREADABLE|_CHECKED) =\s*'([^']+)'/gm;

const fromSources = [
  ...literals('worker/slipCheck.ts', CONSTANT),
  // Retry reasons are only logged; these are the ones written to a row
  ...literals('worker/slipCheck.ts', /reason:\s*'([^']+)'/g),
  ...literals('worker/payments/slip2go.ts', CONSTANT),
  ...literals('worker/payments/verifier.ts', CONSTANT),
  PREVIOUS_QR_REASON,
].filter((reason) => reason !== 'Slip2Go unreachable');

const CODES = [
  '200000',
  '200200',
  '200401',
  '200402',
  '200403',
  '200500',
  '200501',
  '401001',
  '401004',
  '999999',
];

const fromSlip2Go = CODES.flatMap((code) =>
  [{ transRef: 'R1', amount: 90 }, {}].flatMap((data) => {
    const outcome = mapSlip2GoResponse(code, data, { total: 100 });
    return outcome.kind === 'result' ? [outcome.result.reason!] : [];
  }),
);

describe('Slip Check reasons', () => {
  it('finds the reasons in the Worker', () => {
    expect(fromSources).toContain(
      'This Transfer Slip may have been used for another booking: review it',
    );
    expect(fromSources).toContain('Shop QR: check the receiver');
  });

  it.each([...new Set([...fromSources, ...fromSlip2Go])])(
    'recognises %s',
    (reason) => {
      expect(hostErrorText(reason, 'unknown')).not.toBe('unknown');
    },
  );
});
