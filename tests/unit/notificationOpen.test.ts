import { describe, expect, it } from 'vitest';
import { readNotificationOpen } from '../../src/pwa/notificationOpen';
import {
  NOTIFICATION_KIND_PARAM,
  NOTIFICATION_PARAM,
  parsePushKind,
  withNotificationMarker,
} from '../../sw/push';

const ORIGIN = 'https://app.example';

describe('notification marker', () => {
  it('goes from the worker to the page and leaves the rest of the address', () => {
    const url = withNotificationMarker(
      `${ORIGIN}/bookings/abc?tab=1#top`,
      'booking_confirmed',
    );
    expect(readNotificationOpen(url, ORIGIN)).toEqual({
      kind: 'booking_confirmed',
      cleanUrl: `${ORIGIN}/bookings/abc?tab=1#top`,
    });
  });

  it('counts a tap without a kind as unknown', () => {
    const url = withNotificationMarker(`${ORIGIN}/`, null);
    expect(readNotificationOpen(url, ORIGIN)).toEqual({
      kind: 'unknown',
      cleanUrl: `${ORIGIN}/`,
    });
  });

  it('never passes a kind that could hold an ID or text', () => {
    for (const kind of [
      'booking-123',
      'Hello there',
      'a@b.com',
      '1abc',
      'slip_verified',
      '',
    ]) {
      const url = withNotificationMarker(`${ORIGIN}/`, kind);
      expect(new URL(url).searchParams.has(NOTIFICATION_KIND_PARAM)).toBe(
        false,
      );
      expect(
        readNotificationOpen(
          `${ORIGIN}/?${NOTIFICATION_PARAM}=notification&${NOTIFICATION_KIND_PARAM}=${encodeURIComponent(kind)}`,
          ORIGIN,
        )?.kind,
      ).toBe('unknown');
    }
  });

  it('gives a same-origin address for a path that starts with two slashes', () => {
    const open = readNotificationOpen(
      `${ORIGIN}//evil.example/x?from=notification&nk=a`,
      ORIGIN,
    );
    expect(open?.cleanUrl).toBe(`${ORIGIN}//evil.example/x`);
    expect(new URL(open!.cleanUrl).origin).toBe(ORIGIN);
  });

  it('keeps other query values and ignores another origin', () => {
    expect(
      readNotificationOpen(
        `${ORIGIN}/a?x=1&from=notification&nk=slip_rejected&y=2`,
        ORIGIN,
      )?.cleanUrl,
    ).toBe(`${ORIGIN}/a?x=1&y=2`);
    expect(
      readNotificationOpen('https://other.example/?from=notification', ORIGIN),
    ).toBeNull();
  });

  it('ignores an address without the marker', () => {
    expect(readNotificationOpen(`${ORIGIN}/?from=email`, ORIGIN)).toBeNull();
    expect(readNotificationOpen('not a url', ORIGIN)).toBeNull();
  });

  it('reads the kind from the push content only when it is a plain name', () => {
    expect(parsePushKind('{"kind":"booking_confirmed"}')).toBe(
      'booking_confirmed',
    );
    expect(parsePushKind('{"kind":"booking-1"}')).toBeNull();
    expect(parsePushKind('{"kind":"made_up_kind"}')).toBeNull();
    expect(parsePushKind('{"kind":5}')).toBeNull();
    expect(parsePushKind('nope')).toBeNull();
    expect(parsePushKind(null)).toBeNull();
  });
});
