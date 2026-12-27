import { describe, expect, it } from 'vitest';
import {
  sanitizeCapture,
  sanitizeProps,
  sanitizeUrl,
} from '../../shared/utils/analyticsSanitize';

describe('sanitizeUrl', () => {
  it('removes the query string and the fragment', () => {
    expect(sanitizeUrl('https://x.dev/discover?q=a%40b.com#top')).toBe(
      'https://x.dev/discover',
    );
    expect(sanitizeUrl('/listings/pottery?date=2026-12-12&adults=2')).toBe(
      '/listings/pottery',
    );
  });

  it('replaces a booking ID in the path', () => {
    expect(sanitizeUrl('https://x.dev/booking/abc-123/ticket')).toBe(
      'https://x.dev/booking/:id/ticket',
    );
  });

  it('leaves plain text alone', () => {
    expect(sanitizeUrl('direct')).toBe('direct');
  });
});

describe('sanitizeProps', () => {
  it('drops name, email, phone, contact and booking fields', () => {
    const out = sanitizeProps({
      listing_slug: 'pottery',
      name: 'Panisara',
      guestName: 'Panisara',
      email: 'a@b.com',
      contact_phone_or_line: '0812345678',
      phone: '+66 81 234 5678',
      booking_id: 'b1',
      bookingId: 'b1',
      transfer_slip_path: 'u/1.png',
      promptpay_id: '123',
    });
    expect(out).toEqual({ listing_slug: 'pottery' });
  });

  it('keeps SDK fields that only contain a blocked word inside another word', () => {
    const out = sanitizeProps({
      $pathname: '/discover',
      token: 'phc_x',
      distinct_id: 'u1',
    });
    expect(out).toEqual({
      $pathname: '/discover',
      token: 'phc_x',
      distinct_id: 'u1',
    });
  });

  it('cleans nested URL values', () => {
    expect(
      sanitizeProps({ $current_url: 'https://x.dev/discover?q=1#a' }),
    ).toEqual({ $current_url: 'https://x.dev/discover' });
  });
});

describe('sanitizeCapture', () => {
  it('cleans properties, $set and $set_once', () => {
    const out = sanitizeCapture({
      properties: {
        $current_url: 'https://x.dev/booking/b1/ticket?x=1',
        email: 'a@b.com',
      },
      $set: { $referrer: 'https://x.dev/?q=1' },
      $set_once: { $initial_current_url: 'https://x.dev/a#b' },
    });
    expect(out).toEqual({
      properties: { $current_url: 'https://x.dev/booking/:id/ticket' },
      $set: { $referrer: 'https://x.dev/' },
      $set_once: { $initial_current_url: 'https://x.dev/a' },
    });
  });

  it('passes null through', () => {
    expect(sanitizeCapture(null)).toBeNull();
  });
});
