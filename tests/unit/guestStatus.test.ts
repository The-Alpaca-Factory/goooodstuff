import { describe, expect, it } from 'vitest';
import { deriveGuestStatus } from '../../src/utils/guestStatus';
import { guestDisplayName } from '../../src/utils/guestName';
import {
  hostSlipBadge,
  type SlipCheckSummary,
} from '../../shared/utils/slipCheck';
import type { Booking } from '../../shared/types';
import type { DbBookingStatus } from '../../src/services/bookingsService';
import type { HostGuestBooking } from '../../src/services/hostGuestsService';
import { makeBooking } from './fixtures';

function check(
  status: SlipCheckSummary['status'],
  reason: string | null = null,
): SlipCheckSummary {
  return {
    status,
    reason,
    providerRef: 'ref1',
    amount: 100,
    checkedAt: '2026-08-01T10:00:00.000Z',
  };
}

function live(
  dbStatus: DbBookingStatus,
  overrides: Partial<HostGuestBooking> = {},
): HostGuestBooking {
  return {
    ...makeBooking(),
    dbStatus,
    isOverdueSlip: false,
    ...overrides,
  } as HostGuestBooking;
}

// The flags GuestRowCard computed inline before they moved into deriveGuestStatus
function legacyFlags(booking: Booking | HostGuestBooking) {
  const liveBooking = 'dbStatus' in booking ? booking : null;
  const isConfirmed = liveBooking
    ? liveBooking.dbStatus === 'confirmed'
    : booking.status === 'upcoming';
  const isCheckedIn = liveBooking
    ? liveBooking.dbStatus === 'checked_in'
    : booking.status === 'completed';
  return {
    isPendingVerification: liveBooking?.dbStatus === 'pending_verification',
    isConfirmed,
    isCheckedIn,
    isRejected: liveBooking?.dbStatus === 'rejected',
    isRefundPending: liveBooking?.dbStatus === 'cancelled_refund_pending',
    isRefunded: liveBooking?.dbStatus === 'refunded',
    isPlainCancelled: liveBooking
      ? liveBooking.dbStatus === 'cancelled'
      : booking.status === 'cancelled',
    isOverdueSlip: Boolean(liveBooking?.isOverdueSlip),
    slipBadge: liveBooking
      ? hostSlipBadge(liveBooking.slipCheck, {
          confirmed: isConfirmed || isCheckedIn,
          replaced: Boolean(liveBooking.slipReplaced),
        })
      : null,
  };
}

function flagsFromDerived(booking: Booking | HostGuestBooking) {
  const d = deriveGuestStatus(booking);
  return {
    isPendingVerification: d.status === 'pending_verification',
    isConfirmed: d.status === 'confirmed',
    isCheckedIn: d.status === 'checked_in',
    isRejected: d.status === 'rejected',
    isRefundPending: d.status === 'cancelled_refund_pending',
    isRefunded: d.status === 'refunded',
    isPlainCancelled: d.status === 'cancelled',
    isOverdueSlip: d.isOverdueSlip,
    slipBadge: d.slipBadge,
  };
}

const DB_STATUSES: DbBookingStatus[] = [
  'pending_verification',
  'confirmed',
  'checked_in',
  'rejected',
  'cancelled_refund_pending',
  'refunded',
  'cancelled',
];

describe('deriveGuestStatus', () => {
  it.each(DB_STATUSES)('maps live status %s to itself', (dbStatus) => {
    expect(deriveGuestStatus(live(dbStatus)).status).toBe(dbStatus);
  });

  it.each([
    ['upcoming', 'confirmed'],
    ['completed', 'checked_in'],
    ['cancelled', 'cancelled'],
  ] as const)('maps local tab status %s to %s', (tab, expected) => {
    expect(deriveGuestStatus(makeBooking({ status: tab })).status).toBe(
      expected,
    );
  });

  it('gives no status and no slip data for an unknown local status', () => {
    const d = deriveGuestStatus(
      makeBooking({ status: 'unknown' as Booking['status'] }),
    );
    expect(d).toMatchObject({ status: null, slipBadge: null });
  });

  it('flags an Overdue Slip with the 12h window by default', () => {
    const d = deriveGuestStatus(
      live('pending_verification', { isOverdueSlip: true }),
    );
    expect(d).toMatchObject({ isOverdueSlip: true, overdueWindow: '12h' });
  });

  it('uses the 1h window when the Slip Check is fraud', () => {
    const d = deriveGuestStatus(
      live('pending_verification', {
        isOverdueSlip: true,
        slipCheck: check('fraud', 'Edited image'),
      }),
    );
    expect(d).toMatchObject({
      isOverdueSlip: true,
      overdueWindow: '1h',
      slipCheckReason: 'Edited image',
    });
  });

  it('never flags a local Booking as overdue', () => {
    expect(deriveGuestStatus(makeBooking()).isOverdueSlip).toBe(false);
  });

  it('reports a null Slip Check reason when there is none', () => {
    expect(deriveGuestStatus(live('confirmed')).slipCheckReason).toBeNull();
    expect(
      deriveGuestStatus(
        live('pending_verification', { slipCheck: check('mismatch') }),
      ).slipCheckReason,
    ).toBeNull();
  });

  it('matches the old row flags for every status, overdue flag and Slip Check', () => {
    const checks: (SlipCheckSummary | null | undefined)[] = [
      undefined,
      null,
      check('passed'),
      check('mismatch', 'Amount differs'),
      { ...check('mismatch'), rawCode: '200401' },
      check('not_found', 'No such slip'),
      check('fraud', 'Edited image'),
      check('duplicate'),
      check('unchecked'),
      check('needs_host_review'),
    ];
    for (const dbStatus of DB_STATUSES) {
      for (const isOverdueSlip of [false, true]) {
        for (const slipCheck of checks) {
          for (const slipReplaced of [false, true]) {
            const b = live(dbStatus, {
              isOverdueSlip,
              slipCheck,
              slipReplaced,
            });
            expect(flagsFromDerived(b)).toEqual(legacyFlags(b));
          }
        }
      }
    }
    for (const tab of ['upcoming', 'completed', 'cancelled', 'x'] as const) {
      const b = makeBooking({ status: tab as Booking['status'] });
      expect(flagsFromDerived(b)).toEqual(legacyFlags(b));
    }
  });

  it('shows the success Slip badge only once confirmed or checked in', () => {
    const slipCheck = check('passed');
    expect(
      deriveGuestStatus(live('pending_verification', { slipCheck })).slipBadge,
    ).toBeNull();
    expect(
      deriveGuestStatus(live('confirmed', { slipCheck })).slipBadge,
    ).toEqual({
      tone: 'success',
      label: 'Verified by bank · ref ref1',
    });
    expect(
      deriveGuestStatus(live('checked_in', { slipCheck })).slipBadge?.tone,
    ).toBe('success');
  });
});

describe('guestDisplayName', () => {
  it.each([
    ['Nok', 'Nok'],
    ['  Nok  ', 'Nok'],
    ['', 'Guest'],
    ['   ', 'Guest'],
    [undefined, 'Guest'],
    [null, 'Guest'],
  ])('turns %j into %s', (guestName, expected) => {
    expect(guestDisplayName({ guestName })).toBe(expected);
  });
});

describe('deriveGuestStatus on a previous-QR Booking', () => {
  it('warns the Host only while it is pending verification', () => {
    const badge = (status: DbBookingStatus) =>
      deriveGuestStatus(live(status, { paidToPreviousQr: true })).slipBadge;
    expect(badge('pending_verification')?.label).toBe(
      'Paid to your previous QR',
    );
    expect(badge('confirmed')).toBeNull();
    expect(badge('rejected')).toBeNull();
  });
});
