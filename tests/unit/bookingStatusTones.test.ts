// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CheckCircle2, Hourglass, RefreshCw, XCircle } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookingStatusPill } from '../../src/components/booking/BookingStatusPill';
import { BOOKING_TONE_STYLES } from '../../src/components/booking/bookingToneStyles';
import { TicketCard } from '../../src/components/booking/TicketCard';
import { getBookingStatusDisplay } from '../../src/services/bookingDisplay';
import type {
  DbBookingStatus,
  LiveBooking,
} from '../../src/services/bookingsService';
import type { BookingTab } from '../../shared/types';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function makeLive(dbStatus: DbBookingStatus): LiveBooking {
  return { ...makeBooking(), dbStatus } as LiveBooking;
}

describe('getBookingStatusDisplay tones', () => {
  it.each<[DbBookingStatus, string, string]>([
    ['confirmed', 'confirmed', 'Confirmed'],
    ['checked_in', 'checked_in', 'Checked In'],
    ['pending_verification', 'pending', 'Pending Verification'],
    ['rejected', 'destructive', 'Rejected'],
    ['cancelled_refund_pending', 'warning', 'Refund pending'],
    ['refunded', 'confirmed', 'Refunded'],
    ['cancelled', 'destructive', 'Cancelled'],
  ])('maps live %s to %s', (status, tone, shortLabel) => {
    expect(getBookingStatusDisplay(makeLive(status))).toMatchObject({
      tone,
      shortLabel,
    });
  });

  it.each<[BookingTab, string, string]>([
    ['upcoming', 'confirmed', 'Confirmed'],
    ['completed', 'checked_in', 'Checked In'],
    ['cancelled', 'destructive', 'Cancelled'],
  ])('maps local %s to %s', (status, tone, shortLabel) => {
    expect(getBookingStatusDisplay(makeBooking({ status }))).toMatchObject({
      tone,
      shortLabel,
    });
  });
});

describe('BOOKING_TONE_STYLES', () => {
  it('has one class and icon row for each tone', () => {
    const amber = 'bg-amber-500/15 text-amber-900';
    expect(BOOKING_TONE_STYLES).toEqual({
      confirmed: {
        className: 'bg-success/12 text-success-foreground',
        Icon: CheckCircle2,
      },
      checked_in: { className: 'bg-ink text-brand', Icon: CheckCircle2 },
      pending: { className: amber, Icon: Hourglass },
      warning: { className: amber, Icon: RefreshCw },
      destructive: {
        className: 'bg-destructive/10 text-destructive',
        Icon: XCircle,
      },
      neutral: { className: 'bg-secondary text-foreground', Icon: RefreshCw },
    });
  });
});

describe('booking status pills', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
  });

  async function renderPill(
    component: typeof BookingStatusPill,
    status: DbBookingStatus,
  ) {
    await act(async () => {
      root.render(createElement(component, { booking: makeLive(status) }));
    });
    const pill = container.querySelector('span.rounded-full')!;
    return {
      text: pill.textContent,
      className: pill.className,
      icon: pill.querySelector('svg')!.getAttribute('class'),
    };
  }

  it('renders refunded as green with a check', async () => {
    const pill = await renderPill(BookingStatusPill, 'refunded');
    expect(pill.text).toBe('Refunded');
    expect(pill.className).toContain('bg-success/15 text-success-foreground');
    expect(pill.icon).toContain('lucide-check-circle-2');
  });

  it('renders refund-pending as amber with the short label', async () => {
    const pill = await renderPill(
      BookingStatusPill,
      'cancelled_refund_pending',
    );
    expect(pill.text).toBe('Refund pending');
    expect(pill.className).toContain('bg-amber-500/15 text-amber-900');
    expect(pill.icon).toContain('lucide-refresh-cw');
  });

  // refunded is the only booking that reaches the neutral Ticket style
  it.each<[string, DbBookingStatus, string, string]>([
    ['confirmed', 'confirmed', 'bg-ink text-ink-foreground', 'check-circle-2'],
    ['checked_in', 'checked_in', 'bg-ink text-brand', 'check-circle-2'],
    [
      'pending',
      'pending_verification',
      'bg-amber-950 text-amber-100',
      'hourglass',
    ],
    [
      'warning',
      'cancelled_refund_pending',
      'bg-amber-900 text-amber-100',
      'refresh-cw',
    ],
    ['destructive', 'rejected', 'bg-destructive text-white', 'x-circle'],
    ['neutral', 'refunded', 'bg-ink/75 text-white', 'refresh-cw'],
  ])(
    'styles the %s Ticket pill (%s)',
    async (_tone, status, className, icon) => {
      const pill = await renderPill(TicketCard, status);
      expect(pill.className).toContain(className);
      expect(pill.icon).toContain(`lucide-${icon}`);
    },
  );
});
