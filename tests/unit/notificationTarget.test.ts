import { describe, expect, it } from 'vitest';
import {
  getNotificationPath,
  resolveSessionDate,
} from '../../src/utils/notificationTarget';
import type { NotificationItem } from '../../src/utils/notificationText';

const base: NotificationItem = {
  id: 'n1',
  event: 'slip_uploaded',
  createdAt: '2026-12-19T10:00:00Z',
  readAt: null,
  listingTitle: 'Pottery',
  sessionStartsAt: null,
  studioName: 'Clay',
  hasBookingLink: true,
  hasStudioLink: true,
  bookingId: 'b1',
  studioId: 'st1',
  listingSlug: 'pottery-basics',
  sessionId: 's1',
};

const path = (event: string, extra: Partial<NotificationItem> = {}) =>
  getNotificationPath({ ...base, event, ...extra });

describe('getNotificationPath', () => {
  it('opens the Guest List on the Session for Host Booking events', () => {
    expect(path('slip_uploaded')).toBe(
      '/host/pottery-basics/guests?session=s1',
    );
    expect(path('guest_cancelled')).toBe(
      '/host/pottery-basics/guests?session=s1',
    );
    expect(path('slip_uploaded', { sessionId: null })).toBe(
      '/host/pottery-basics/guests',
    );
  });

  it('opens the Studio profile for Host Verification events', () => {
    expect(path('host_approved')).toBe('/host/studio');
    expect(path('host_rejected')).toBe('/host/studio');
  });

  it('opens the Ticket for every Guest event', () => {
    for (const event of [
      'booking_approved',
      'booking_rejected',
      'session_cancelled',
      'booking_refunded',
    ]) {
      expect(path(event)).toBe('/booking/b1/ticket');
    }
  });

  it('returns null when the Booking, Listing or Studio is gone', () => {
    expect(path('slip_uploaded', { bookingId: null })).toBeNull();
    expect(path('slip_uploaded', { listingSlug: null })).toBeNull();
    expect(path('host_approved', { studioId: null })).toBeNull();
    expect(path('booking_approved', { bookingId: null })).toBeNull();
  });

  it('returns null for an unknown event', () => {
    expect(path('something_else')).toBeNull();
  });
});

describe('resolveSessionDate', () => {
  const sessions = [{ id: 's1', dateIso: '2026-12-20' }];

  it('reads the date from the Listing sessions, then from the bookings', () => {
    expect(resolveSessionDate('s1', sessions, [])).toBe('2026-12-20');
    expect(
      resolveSessionDate('s2', sessions, [
        { sessionId: 's2', date: '2026-12-21' },
      ]),
    ).toBe('2026-12-21');
  });

  it('ignores an unknown id or none', () => {
    expect(resolveSessionDate('zzz', sessions, [])).toBeNull();
    expect(resolveSessionDate(null, sessions, [])).toBeNull();
  });
});
