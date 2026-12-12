import { describe, expect, it } from 'vitest';
import {
  FREE_CANCELLATION_CUTOFF_MS,
  getGuestCancellationEligibility,
} from '../../src/services/cancellationService';
import type { DbBookingStatus } from '../../src/services/bookingsService';

const NOW_MS = Date.parse('2026-06-01T03:00:00.000Z');
const CUTOFF_LABEL = 'Within 24h cutoff — non-refundable';

function booking(
  overrides: {
    dbStatus?: DbBookingStatus;
    cancellationPolicySnapshot?: string;
    startsAt?: string;
  } = {},
) {
  return {
    dbStatus: 'confirmed' as DbBookingStatus,
    cancellationPolicySnapshot: 'free_24h',
    startsAt: new Date(NOW_MS + FREE_CANCELLATION_CUTOFF_MS * 2).toISOString(),
    ...overrides,
  } as Parameters<typeof getGuestCancellationEligibility>[0];
}

function startsInMs(ms: number) {
  return new Date(NOW_MS + ms).toISOString();
}

describe('getGuestCancellationEligibility', () => {
  const statuses: [DbBookingStatus, boolean][] = [
    ['pending_verification', true],
    ['confirmed', true],
    ['checked_in', false],
    ['rejected', false],
    ['cancelled_refund_pending', false],
    ['refunded', false],
    ['cancelled', false],
  ];

  it.each(statuses)(
    'status %s -> canCancel %s',
    (dbStatus, expectedCanCancel) => {
      const result = getGuestCancellationEligibility(
        booking({ dbStatus }),
        NOW_MS,
      );
      expect(result).toEqual({
        canCancel: expectedCanCancel,
        reasonLabel: null,
      });
    },
  );

  it('rejects a policy other than free_24h as non-refundable', () => {
    const result = getGuestCancellationEligibility(
      booking({ cancellationPolicySnapshot: 'non_refundable' }),
      NOW_MS,
    );
    expect(result.canCancel).toBe(false);
    expect(result.reasonLabel).toBe('Non-refundable');
  });

  it('does not allow cancelling exactly at the cutoff', () => {
    const result = getGuestCancellationEligibility(
      booking({ startsAt: startsInMs(FREE_CANCELLATION_CUTOFF_MS) }),
      NOW_MS,
    );
    expect(result.canCancel).toBe(false);
    expect(result.reasonLabel).toBe(CUTOFF_LABEL);
  });

  it('allows cancelling 1 ms before the cutoff', () => {
    const result = getGuestCancellationEligibility(
      booking({ startsAt: startsInMs(FREE_CANCELLATION_CUTOFF_MS + 1) }),
      NOW_MS,
    );
    expect(result.canCancel).toBe(true);
    expect(result.reasonLabel).toBeNull();
  });

  it('rejects a session that already started', () => {
    const result = getGuestCancellationEligibility(
      booking({ startsAt: startsInMs(-60_000) }),
      NOW_MS,
    );
    expect(result.canCancel).toBe(false);
    expect(result.reasonLabel).toBe(CUTOFF_LABEL);
  });

  it('rejects an invalid startsAt with the cutoff label', () => {
    const result = getGuestCancellationEligibility(
      booking({ startsAt: 'not-a-date' }),
      NOW_MS,
    );
    expect(result.canCancel).toBe(false);
    expect(result.reasonLabel).toBe(CUTOFF_LABEL);
  });
});
