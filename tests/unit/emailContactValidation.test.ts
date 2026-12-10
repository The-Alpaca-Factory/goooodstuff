import { describe, expect, it } from 'vitest';
import {
  looksLikePhoneContact,
  validateEmailAddress,
  validateEmailOrThaiPhone,
} from '../../src/utils/emailContactValidation';

const EXAMPLE = 'ploy@goooodstuff.th';

describe('validateEmailAddress', () => {
  it('asks for an address when the value is blank', () => {
    expect(validateEmailAddress('   ', EXAMPLE)).toBe(
      'Please enter your email address.',
    );
  });

  it('accepts a valid address with surrounding spaces', () => {
    expect(validateEmailAddress('  ploy@goooodstuff.th ', EXAMPLE)).toBeNull();
  });

  it.each([
    'ploy',
    'ploy@',
    'ploy@goooodstuff',
    'ploy@goooodstuff.t',
    'a b@c.th',
  ])('rejects %s and shows the example address', (value) => {
    expect(validateEmailAddress(value, EXAMPLE)).toBe(
      'Please enter a valid email address (e.g. ploy@goooodstuff.th).',
    );
  });
});

describe('validateEmailOrThaiPhone', () => {
  it('asks for a value when blank', () => {
    expect(validateEmailOrThaiPhone('', EXAMPLE)).toBe(
      'Please enter your email or Thai phone number.',
    );
  });

  it('validates as an email when the value has an @', () => {
    expect(validateEmailOrThaiPhone('ploy@goooodstuff.th', EXAMPLE)).toBeNull();
    expect(validateEmailOrThaiPhone('ploy@bad', EXAMPLE)).toBe(
      'Please enter a valid email address (e.g. ploy@goooodstuff.th).',
    );
  });

  it.each(['081-234-5678', '+66 81 234 5678', '(02) 123 4567'])(
    'accepts the phone number %s',
    (value) => {
      expect(validateEmailOrThaiPhone(value, EXAMPLE)).toBeNull();
    },
  );

  it.each(['1234567', '081-abc-5678', 'hello'])('rejects %s', (value) => {
    expect(validateEmailOrThaiPhone(value, EXAMPLE)).toBe(
      'Enter a valid email or Thai phone number (at least 8 digits).',
    );
  });
});

describe('looksLikePhoneContact', () => {
  it('is true for values that start with a digit or plus and have no @', () => {
    expect(looksLikePhoneContact('081-234-5678')).toBe(true);
    expect(looksLikePhoneContact(' +66812345678')).toBe(true);
  });

  it('is false for blank values, emails and plain text', () => {
    expect(looksLikePhoneContact('')).toBe(false);
    expect(looksLikePhoneContact('   ')).toBe(false);
    expect(looksLikePhoneContact('081@x.th')).toBe(false);
    expect(looksLikePhoneContact('ploy')).toBe(false);
  });
});
