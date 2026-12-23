import { describe, expect, it } from 'vitest';
import { authErrorText, authMessageKey } from '../../src/utils/authMessageKey';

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

  it('keeps a known message, which can say more than its code', () => {
    const message = 'Password should be at least 8 characters.';
    expect(authErrorText({ message, code: 'weak_password' })).toBe(message);
  });
});
