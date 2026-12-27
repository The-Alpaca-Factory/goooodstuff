import { describe, expect, it } from 'vitest';
import {
  isSafeListingImageUrl,
  isSafeQrImageUrl,
  migrateLegacyActivityImageUrl,
} from '../../shared/utils/url';

describe('migrateLegacyActivityImageUrl', () => {
  it.each([
    ['/images/activities/pottery-1.png', '/images/activities/pottery-1.webp'],
    [
      '/goooodstuff/images/activities/kayak-3.png',
      '/goooodstuff/images/activities/kayak-3.webp',
    ],
  ])('rewrites %s', (input, expected) => {
    expect(migrateLegacyActivityImageUrl(input)).toBe(expected);
  });

  it.each([
    '/images/activities/pottery-1.webp',
    '/images/other/pottery-1.png',
    'https://x.test/images/activities/pottery-1.png',
    'data:image/png;base64,iVBORw0KGgo=',
  ])('leaves %s unchanged', (input) => {
    expect(migrateLegacyActivityImageUrl(input)).toBe(input);
  });
});

describe('isSafeQrImageUrl', () => {
  it.each([
    'https://abc.supabase.co/storage/v1/object/public/promptpay-qrs/qr.png',
    'http://127.0.0.1:54321/storage/v1/object/public/promptpay-qrs/qr.png',
    'http://localhost:54321/qr.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/jpeg;base64,/9j/4AAQ',
  ])('accepts %s', (url) => {
    expect(isSafeQrImageUrl(url)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' https://example.com/qr.png',
    'http://example.com/qr.png',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'vbscript:msgbox(1)',
    '//example.com/qr.png',
    '/images/qr.png',
    '',
    null,
    undefined,
    42,
  ])('rejects %s', (url) => {
    expect(isSafeQrImageUrl(url)).toBe(false);
  });
});

describe('isSafeListingImageUrl', () => {
  it.each([
    '/images/activities/pottery-1.webp',
    'https://images.example.com/cover.jpg',
    'data:image/webp;base64,UklGR',
  ])('accepts %s', (url) => {
    expect(isSafeListingImageUrl(url)).toBe(true);
  });

  it.each([
    '//example.com/cover.jpg',
    'http://example.com/cover.jpg',
    'javascript:alert(1)',
    'data:text/html,hi',
  ])('rejects %s', (url) => {
    expect(isSafeListingImageUrl(url)).toBe(false);
  });
});
