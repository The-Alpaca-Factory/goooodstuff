import { describe, expect, it } from 'vitest';
import {
  buildNotificationText,
  formatRelativeTime,
  formatUnreadBadge,
  type NotificationItem,
} from '../../src/utils/notificationText';
import { mapNotificationRow } from '../../src/services/notificationsService';

const base: NotificationItem = {
  id: 'n1',
  event: 'slip_uploaded',
  createdAt: '2026-12-19T10:00:00Z',
  readAt: null,
  listingTitle: 'Pottery Basics',
  sessionStartsAt: '2026-12-20T03:00:00Z',
  studioName: 'Clay Studio',
  hasBookingLink: true,
  hasStudioLink: false,
  bookingId: 'b1',
  studioId: null,
  listingSlug: 'pottery-basics',
  sessionId: 's1',
};

describe('buildNotificationText', () => {
  it('names the Listing and the Bangkok Session time for a Booking event', () => {
    expect(buildNotificationText(base, 'en')).toEqual({
      title: 'New Transfer Slip to check',
      detail: 'Pottery Basics · Sun 20 Dec 2026, 10:00',
    });
    expect(
      buildNotificationText({ ...base, event: 'guest_cancelled' }, 'en').title,
    ).toBe('A Guest cancelled a Booking');
  });

  it.each([
    ['booking_approved', 'Your Booking was approved'],
    ['booking_rejected', 'Your Booking was not approved'],
    ['session_cancelled', 'The Host cancelled a Session you booked'],
    ['booking_refunded', 'Your Booking was refunded'],
  ])('writes the Guest text for %s', (event, title) => {
    expect(buildNotificationText({ ...base, event }, 'en')).toEqual({
      title,
      detail: 'Pottery Basics · Sun 20 Dec 2026, 10:00',
    });
  });

  it('shows no Host contact or reason text for a rejected Booking', () => {
    const text = buildNotificationText(
      { ...base, event: 'booking_rejected' },
      'en',
    );
    expect(JSON.stringify(text)).not.toMatch(/reason|phone|line|@/i);
  });

  it('names the Studio for Host Verification events', () => {
    const item = { ...base, hasBookingLink: false, hasStudioLink: true };
    expect(
      buildNotificationText({ ...item, event: 'host_approved' }, 'en'),
    ).toEqual({
      title: 'Your Studio was approved',
      detail: 'Clay Studio',
    });
    expect(
      buildNotificationText({ ...item, event: 'host_rejected' }, 'en').title,
    ).toBe('Your Studio was not approved');
  });

  it('shows a fallback line when the link is gone', () => {
    const gone = {
      ...base,
      listingTitle: null,
      sessionStartsAt: null,
      hasBookingLink: false,
    };
    expect(buildNotificationText(gone, 'en').detail).toBe(
      'This item is no longer available.',
    );
    expect(
      buildNotificationText(
        {
          ...gone,
          event: 'host_approved',
          studioName: null,
          hasStudioLink: false,
        },
        'en',
      ).detail,
    ).toBe('This item is no longer available.');
  });

  it('uses a plain fallback for other events', () => {
    expect(
      buildNotificationText({ ...base, event: 'booking_confirmed' }, 'en'),
    ).toEqual({
      title: 'You have a new notification',
      detail: null,
    });
  });

  it('does not crash with a null join and a kept link', () => {
    const item = { ...base, listingTitle: null, sessionStartsAt: null };
    expect(buildNotificationText(item, 'en').detail).toBeNull();
  });
});

describe('formatUnreadBadge', () => {
  it('hides at 0, shows the count to 9 and 9+ above', () => {
    expect(formatUnreadBadge(0)).toBeNull();
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(9)).toBe('9');
    expect(formatUnreadBadge(10)).toBe('9+');
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-12-19T10:00:00Z');
  it('words recent times', () => {
    expect(formatRelativeTime('2026-12-19T09:59:40Z', 'en', now)).toBe(
      'Just now',
    );
    expect(formatRelativeTime('2026-12-19T09:30:00Z', 'en', now)).toBe(
      '30 min ago',
    );
    expect(formatRelativeTime('2026-12-19T07:00:00Z', 'en', now)).toBe(
      '3 h ago',
    );
    expect(formatRelativeTime('2026-12-17T10:00:00Z', 'en', now)).toBe(
      '2 d ago',
    );
    expect(formatRelativeTime('nope', 'en', now)).toBe('');
  });
});

describe('mapNotificationRow', () => {
  it('reads array and object joins and null links', () => {
    const row = {
      id: 'n',
      event: 'slip_uploaded',
      booking_id: 'b',
      studio_id: null,
      created_at: '2026-12-19T10:00:00Z',
      read_at: null,
      bookings: {
        session_id: 's',
        listings: [{ slug: 'slug', title: 'T' }],
        sessions: { starts_at: 'S' },
      },
      studios: null,
    };
    const item = mapNotificationRow(row);
    expect(item.listingTitle).toBe('T');
    expect(item.sessionStartsAt).toBe('S');
    expect(item).toMatchObject({
      bookingId: 'b',
      studioId: null,
      listingSlug: 'slug',
      sessionId: 's',
    });
    expect(
      mapNotificationRow({ ...row, booking_id: null, bookings: null })
        .hasBookingLink,
    ).toBe(false);
  });
});
