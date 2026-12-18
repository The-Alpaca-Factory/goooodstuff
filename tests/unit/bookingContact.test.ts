import { describe, expect, it } from 'vitest';
import {
  isPrefillableContact,
  resolveInitialContact,
} from '../../src/utils/bookingContact';

describe('isPrefillableContact', () => {
  it.each([
    '081-234-5678',
    '0812345678',
    '081 234 5678',
    '+66 81 234 5678',
    '+66812345678',
    '021234567',
    '+66 081-234-5678',
    'mylineid',
    'mint.line_99',
    '@lineid',
    '@shopname',
  ])('keeps %s', (value) => {
    expect(isPrefillableContact(value)).toBe(true);
  });

  it.each([
    'a@b.co',
    'mint@example.com',
    '@a@b.co',
    'x@y',
    '',
    '   ',
    '12',
    'has space id',
  ])('skips %j', (value) => {
    expect(isPrefillableContact(value)).toBe(false);
  });

  it('skips a missing value', () => {
    expect(isPrefillableContact(null)).toBe(false);
    expect(isPrefillableContact(undefined)).toBe(false);
  });
});

describe('resolveInitialContact', () => {
  it('prefers the database contact', () => {
    expect(resolveInitialContact(' 081-234-5678 ', 'mylineid')).toBe(
      '081-234-5678',
    );
  });

  it('falls back to the profile contact', () => {
    expect(resolveInitialContact(null, 'mylineid')).toBe('mylineid');
  });

  it('skips an email in either place', () => {
    expect(resolveInitialContact('a@b.co', 'mylineid')).toBe('mylineid');
    expect(resolveInitialContact('a@b.co', 'c@d.co')).toBe('');
    expect(resolveInitialContact(null, 'a@b.co')).toBe('');
  });
});
