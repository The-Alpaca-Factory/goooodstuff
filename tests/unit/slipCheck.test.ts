import { describe, expect, it } from 'vitest';
import {
  canReplaceSlip,
  guestSlipState,
  hostSlipBadge,
  latestSlipCheck,
  type SlipCheckSummary,
} from '../../shared/utils/slipCheck';
import { filterBookingsByStatus } from '../../src/utils/hostGuestsBuckets';
import {
  isOverduePendingSlip,
  type HostGuestBooking,
} from '../../src/services/hostGuestsService';

const summary = (
  status: SlipCheckSummary['status'],
  extra: Partial<SlipCheckSummary> = {},
): SlipCheckSummary => ({
  status,
  reason: null,
  providerRef: null,
  amount: null,
  checkedAt: '2026-12-12T10:00:00Z',
  ...extra,
});

describe('latestSlipCheck', () => {
  it('returns null without rows', () => {
    expect(latestSlipCheck(null)).toBeNull();
    expect(latestSlipCheck([])).toBeNull();
  });

  it('picks the newest row and reads the amount as a number', () => {
    expect(
      latestSlipCheck([
        {
          status: 'mismatch',
          reason: 'old',
          provider_ref: 'A',
          amount: '400.00',
          created_at: '2026-12-12T10:00:00Z',
        },
        {
          status: 'passed',
          reason: 'ok',
          provider_ref: 'B',
          amount: 500,
          created_at: '2026-12-12T11:00:00Z',
        },
      ]),
    ).toEqual({
      status: 'passed',
      reason: 'ok',
      providerRef: 'B',
      rawCode: null,
      amount: 500,
      checkedAt: '2026-12-12T11:00:00Z',
    });
  });
});

describe('hostSlipBadge', () => {
  it('shows Verified by bank with the reference on a confirmed Booking', () => {
    expect(
      hostSlipBadge(summary('passed', { providerRef: 'REF9' }), {
        confirmed: true,
        replaced: false,
      }),
    ).toEqual({ tone: 'success', label: 'Verified by bank · ref REF9' });
  });

  const onPreviousQr = {
    confirmed: false,
    replaced: false,
    previousQr: true,
  };

  it.each([
    ['no result', null],
    ['a pass', summary('passed', { reason: 'Paid to your previous QR' })],
  ])('shows Paid to your previous QR for %s', (_name, check) => {
    expect(hostSlipBadge(check, onPreviousQr)).toMatchObject({
      tone: 'warning',
      label: 'Paid to your previous QR',
    });
  });

  it.each([
    ['unchecked', 'Not auto-checked: review the slip', 'warning'],
    ['mismatch', 'Paid ฿400, expected ฿500', 'warning'],
    ['not_found', 'Slip not found at the bank', 'warning'],
    // The reason a QR with no readable Target gets
    ['needs_host_review', 'QR could not be read', 'warning'],
    ['fraud', 'Possible fake slip', 'danger'],
  ] as const)(
    'keeps the %s reason and adds the previous QR',
    (status, label, tone) => {
      const badge = hostSlipBadge(
        summary(status, { reason: label }),
        onPreviousQr,
      );
      expect(badge).toMatchObject({ tone, label });
      expect(badge?.detail).toContain('Paid to your previous QR');
    },
  );

  it('shows the amounts of a mismatch', () => {
    expect(
      hostSlipBadge(
        summary('mismatch', { reason: 'Paid ฿400, expected ฿500' }),
        {
          confirmed: false,
          replaced: false,
        },
      ),
    ).toMatchObject({ tone: 'warning', label: 'Paid ฿400, expected ฿500' });
  });

  it('shows a red badge for fraud and adds Slip replaced', () => {
    expect(
      hostSlipBadge(summary('fraud'), { confirmed: false, replaced: true }),
    ).toMatchObject({
      tone: 'danger',
      detail: 'Slip replaced',
    });
  });

  it('says Not auto-checked for unchecked', () => {
    expect(
      hostSlipBadge(summary('unchecked'), { confirmed: false, replaced: false })
        ?.label,
    ).toBe('Not auto-checked: review the slip');
  });

  it('shows nothing without a check, or a stale failure after the Host confirmed', () => {
    expect(
      hostSlipBadge(null, { confirmed: false, replaced: false }),
    ).toBeNull();
    expect(
      hostSlipBadge(summary('mismatch'), { confirmed: true, replaced: false }),
    ).toBeNull();
  });
});

describe('receiver mismatch (200401)', () => {
  const receiver = summary('mismatch', {
    rawCode: '200401',
    reason: 'Paid to a different PromptPay than your QR',
  });

  it('shows the Host the receiver text', () => {
    expect(
      hostSlipBadge(receiver, { confirmed: false, replaced: false }),
    ).toMatchObject({
      tone: 'warning',
      label: 'Paid to a different PromptPay than your QR',
    });
  });

  it('rewrites an old row that carries the previous reason text', () => {
    expect(
      hostSlipBadge(
        summary('mismatch', {
          rawCode: '200401',
          reason: "Paid to a different account than the Host's PromptPay",
        }),
        { confirmed: false, replaced: false },
      )?.label,
    ).toBe('Paid to a different PromptPay than your QR');
  });

  it('does not say a receiver mismatch was paid to the previous QR', () => {
    const options = { confirmed: false, replaced: false, previousQr: true };
    expect(hostSlipBadge(receiver, options)).toMatchObject({
      label: 'Paid to a different PromptPay than your QR',
      detail: 'Guest was shown your previous QR',
    });
  });

  it('is not replaceable and sends the Guest to the Host', () => {
    expect(canReplaceSlip(receiver, false)).toBe(false);
    expect(guestSlipState(receiver, { checking: false, queued: false })).toBe(
      'host_check',
    );
  });

  it('keeps amount and date mismatches replaceable', () => {
    for (const rawCode of ['200402', '200403', null]) {
      const other = summary('mismatch', { rawCode });
      expect(canReplaceSlip(other, false)).toBe(true);
      expect(guestSlipState(other, { checking: false, queued: false })).toBe(
        'failed',
      );
    }
  });
});

describe('canReplaceSlip', () => {
  it('allows one replacement after a mismatch, not found or fraud result', () => {
    for (const status of ['mismatch', 'not_found', 'fraud'] as const) {
      expect(canReplaceSlip(summary(status), false)).toBe(true);
      expect(canReplaceSlip(summary(status), true)).toBe(false);
    }
  });

  it('refuses after other results', () => {
    for (const status of [
      'passed',
      'unchecked',
      'duplicate',
      'needs_host_review',
    ] as const) {
      expect(canReplaceSlip(summary(status), false)).toBe(false);
    }
    expect(canReplaceSlip(null, false)).toBe(false);
  });
});

describe('overdue reminder after a fraud flag', () => {
  const created = '2026-12-12T10:00:00Z';
  const in2h = new Date('2026-12-12T12:00:00Z').getTime();

  it('fires after 1 hour for fraud and after 12 hours otherwise', () => {
    expect(
      isOverduePendingSlip('pending_verification', created, in2h, true),
    ).toBe(true);
    expect(isOverduePendingSlip('pending_verification', created, in2h)).toBe(
      false,
    );
    expect(isOverduePendingSlip('confirmed', created, in2h, true)).toBe(false);
  });
});

describe('fraud first in the Host queue', () => {
  const live = (id: string, status: string, fraud = false) =>
    ({
      id,
      dbStatus: status,
      source: 'supabase',
      slipCheck: fraud ? summary('fraud') : null,
    }) as unknown as HostGuestBooking;

  it('moves a pending fraud Booking to the top and keeps the rest in order', () => {
    const rows = [
      live('a', 'pending_verification'),
      live('b', 'pending_verification', true),
      live('c', 'confirmed'),
    ];
    expect(filterBookingsByStatus(rows, 'all').map((b) => b.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
});

describe('guestSlipState', () => {
  it('keeps checking while polling', () => {
    expect(
      guestSlipState(summary('passed'), { checking: true, queued: true }),
    ).toBe('checking');
  });

  it('shows host confirm for a passed check that never confirmed, once polling ended', () => {
    expect(
      guestSlipState(summary('passed'), { checking: false, queued: true }),
    ).toBe('host_confirm');
  });

  it('shows host confirm when a queued check left no result', () => {
    expect(guestSlipState(null, { checking: false, queued: true })).toBe(
      'host_confirm',
    );
    expect(guestSlipState(null, { checking: false, queued: false })).toBe(
      'none',
    );
  });

  it('shows failed for mismatch, not found and fraud', () => {
    for (const status of ['mismatch', 'not_found', 'fraud'] as const) {
      expect(
        guestSlipState(summary(status), { checking: false, queued: false }),
      ).toBe('failed');
    }
    expect(
      guestSlipState(summary('unchecked'), { checking: false, queued: false }),
    ).toBe('host_confirm');
  });
});
