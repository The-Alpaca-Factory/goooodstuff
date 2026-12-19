import { describe, expect, it } from 'vitest';
import {
  FALLBACK_BODY,
  FALLBACK_TAG,
  FALLBACK_TITLE,
  parsePushText,
  resolveTapUrl,
} from '../../../sw/push';

const ORIGIN = 'https://app.example';

describe('parsePushText', () => {
  it('reads a normal message', () => {
    expect(
      parsePushText(
        JSON.stringify({
          title: 'Booking confirmed',
          body: 'Pottery class, Sat 10:00',
          path: '/bookings/abc',
          tag: 'booking-abc',
        }),
      ),
    ).toEqual({
      title: 'Booking confirmed',
      body: 'Pottery class, Sat 10:00',
      path: '/bookings/abc',
      tag: 'booking-abc',
    });
  });

  it('shows the general text when the content is unreadable', () => {
    for (const raw of [null, undefined, '', 'not json', '{"a":', '42', '[]']) {
      expect(parsePushText(raw)).toEqual({
        title: FALLBACK_TITLE,
        body: FALLBACK_BODY,
        path: '/',
        tag: FALLBACK_TAG,
      });
    }
  });

  it('shows the general text when the fields are empty or not text', () => {
    const display = parsePushText(JSON.stringify({ title: '', body: 5 }));
    expect(display.title).toBe(FALLBACK_TITLE);
    expect(display.body).toBe(FALLBACK_BODY);
  });

  it('keeps a readable title when the body is missing', () => {
    expect(parsePushText('{"title":"Hello"}')).toMatchObject({
      title: 'Hello',
      body: '',
    });
  });
});

describe('resolveTapUrl', () => {
  it('follows a path inside the app', () => {
    expect(resolveTapUrl('/bookings/abc?x=1', ORIGIN, '/')).toBe(
      `${ORIGIN}/bookings/abc?x=1`,
    );
  });

  it('adds a non-root base path', () => {
    expect(resolveTapUrl('/bookings/abc', ORIGIN, '/app/')).toBe(
      `${ORIGIN}/app/bookings/abc`,
    );
  });

  it('opens the start page for a link to another site', () => {
    for (const link of [
      'https://evil.example/x',
      '//evil.example/x',
      '/\\evil.example',
      'javascript:alert(1)',
      'bookings/abc',
      '',
      null,
      42,
    ]) {
      expect(resolveTapUrl(link, ORIGIN, '/')).toBe(`${ORIGIN}/`);
    }
    expect(resolveTapUrl('https://evil.example', ORIGIN, '/app/')).toBe(
      `${ORIGIN}/app/`,
    );
  });
});
