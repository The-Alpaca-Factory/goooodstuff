import { describe, expect, it } from 'vitest';
import {
  SLIP_POLL_INTERVAL_MS,
  isSlipCheckSettled,
  slipPollDelay,
} from '../../src/utils/slipPolling';

type B = Parameters<typeof isSlipCheckSettled>[0];

const check = (status: string, checkedAt = '2026-01-01T10:00:10Z') =>
  ({
    status,
    reason: null,
    providerRef: null,
    amount: null,
    checkedAt,
  }) as B['slipCheck'];

const pending = (over: Partial<B> = {}): B => ({
  dbStatus: 'pending_verification',
  slipCheck: null,
  slipReplacedAt: null,
  ...over,
});

describe('isSlipCheckSettled', () => {
  it('is false while pending with no check', () => {
    expect(isSlipCheckSettled(pending())).toBe(false);
  });
  it('is false after a pass, until the status changes', () => {
    expect(isSlipCheckSettled(pending({ slipCheck: check('passed') }))).toBe(
      false,
    );
    expect(
      isSlipCheckSettled(
        pending({ dbStatus: 'confirmed', slipCheck: check('passed') }),
      ),
    ).toBe(true);
  });
  it('is true for a pass that waits for the Host', () => {
    const slipCheck = {
      ...check('passed')!,
      reason: 'Paid to your previous QR',
    };
    expect(isSlipCheckSettled(pending({ slipCheck }))).toBe(true);
  });
  it('is true for any other result', () => {
    expect(isSlipCheckSettled(pending({ slipCheck: check('mismatch') }))).toBe(
      true,
    );
  });
  it('ignores a result from before a replacement', () => {
    const replaced = '2026-01-01T10:05:00Z';
    expect(
      isSlipCheckSettled(
        pending({ slipCheck: check('mismatch'), slipReplacedAt: replaced }),
      ),
    ).toBe(false);
    expect(
      isSlipCheckSettled(
        pending({
          slipCheck: check('mismatch', '2026-01-01T10:05:09Z'),
          slipReplacedAt: replaced,
        }),
      ),
    ).toBe(true);
  });
});

describe('slipPollDelay', () => {
  it('does not poll unless a check was queued', () => {
    expect(slipPollDelay({ checking: false, booking: pending() })).toBe(false);
  });
  it('does not poll without a Booking', () => {
    expect(slipPollDelay({ checking: true, booking: null })).toBe(false);
  });
  it('polls at the interval while unsettled', () => {
    expect(slipPollDelay({ checking: true, booking: pending() })).toBe(
      SLIP_POLL_INTERVAL_MS,
    );
  });
  it('stops at a result', () => {
    expect(
      slipPollDelay({
        checking: true,
        booking: pending({ slipCheck: check('fraud') }),
      }),
    ).toBe(false);
  });
});
