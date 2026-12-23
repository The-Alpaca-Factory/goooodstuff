import { describe, expect, it } from 'vitest';
import { authErrorText } from '../../src/utils/authErrorText';
import { authMessageKey } from '../../src/utils/authMessageKey';

describe('authMessageKey', () => {
  it.each([
    [
      'Unable to validate email address: invalid format',
      'errors.invalidEmailFormat',
    ],
    ['Request rate limit reached', 'errors.requestRateLimit'],
    [
      'Password is known to be weak and easy to guess, please choose a different one.',
      'errors.weakPassword',
    ],
    ['relation "users" does not exist', 'common:errors.generic'],
  ])('finds the message for %s', (message, key) => {
    expect(authMessageKey(message)).toEqual({ key });
  });
});

describe('authErrorText', () => {
  it('takes the known text for the code when the message is unknown', () => {
    expect(
      authErrorText({ message: 'Too fast', code: 'over_request_rate_limit' }),
    ).toBe('Request rate limit reached');
  });

  it.each([
    'invalid_credentials',
    'email_not_confirmed',
    'otp_expired',
    'user_already_exists',
    'over_email_send_rate_limit',
    'over_request_rate_limit',
    'same_password',
    'signup_disabled',
    'weak_password',
    'email_address_invalid',
  ])('has a translated message for %s', (code) => {
    const text = authErrorText({ message: 'Reworded', code });
    expect(authMessageKey(text).key).toMatch(/^errors\./);
  });

  it('keeps a known message, which can say more than its code', () => {
    const message = 'Password should be at least 8 characters.';
    expect(authErrorText({ message, code: 'weak_password' })).toBe(message);
  });
});
