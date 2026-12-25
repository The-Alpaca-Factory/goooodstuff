import { describe, expect, it } from 'vitest';
import {
  buildOAuthCallbackUrl,
  parseOAuthCallbackError,
} from '../../src/utils/oauthCallback';
import { authMessageKey } from '../../src/utils/authMessageKey';

describe('parseOAuthCallbackError', () => {
  it('returns null when no error params are present', () => {
    expect(parseOAuthCallbackError('', '')).toBeNull();
    expect(parseOAuthCallbackError('?redirect=%2Fbookings', '')).toBeNull();
    expect(parseOAuthCallbackError('', '#access_token=abc')).toBeNull();
  });

  it('returns a friendly message when a sign-in is cancelled', () => {
    expect(
      parseOAuthCallbackError(
        '?error=access_denied&error_description=User+denied+access',
        '',
      ),
    ).toBe('Sign-in was cancelled. You can try again anytime.');
    expect(parseOAuthCallbackError('', '#error=access_denied')).toBe(
      'Sign-in was cancelled. You can try again anytime.',
    );
  });

  it('returns decoded error_description from query or hash', () => {
    expect(
      parseOAuthCallbackError(
        '?error=server_error&error_description=Unable+to+exchange+external+code',
        '',
      ),
    ).toBe('Unable to exchange external code');
    expect(
      parseOAuthCallbackError(
        '',
        '#error=invalid_request&error_description=Redirect%20URL%20not%20allowed',
      ),
    ).toBe('Redirect URL not allowed');
  });

  it.each([
    [
      'identity_already_exists',
      'server_error',
      'This Facebook or LINE login is already connected to a Goooodstuff account. Use another one.',
    ],
    [
      'email_exists',
      'server_error',
      'This email is already used by another account. Sign in to that account, or use another email.',
    ],
    [
      'provider_email_needs_verification',
      'access_denied',
      'Check your email to confirm your address, then sign in again.',
    ],
  ])('returns the text for %s', (errorCode, error, text) => {
    const params = `error=${error}&error_code=${errorCode}&error_description=Reworded`;
    expect(parseOAuthCallbackError(`?${params}`, '')).toBe(text);
    expect(parseOAuthCallbackError('', `#${params}`)).toBe(text);
    expect(authMessageKey(text).key).toMatch(/^errors\./);
  });

  it('falls back to a generic message when only error code is present', () => {
    expect(parseOAuthCallbackError('?error=server_error', '')).toBe(
      'Could not complete sign-in. Please try again.',
    );
  });
});

describe('buildOAuthCallbackUrl', () => {
  it('builds a login callback URL at root or subpath base', () => {
    expect(buildOAuthCallbackUrl('http://localhost:5173', '/')).toBe(
      'http://localhost:5173/login',
    );
    expect(
      buildOAuthCallbackUrl(
        'https://the-alpaca-factory.github.io',
        '/goooodstuff/',
      ),
    ).toBe('https://the-alpaca-factory.github.io/goooodstuff/login');
    expect(
      buildOAuthCallbackUrl(
        'https://the-alpaca-factory.github.io',
        '/goooodstuff',
      ),
    ).toBe('https://the-alpaca-factory.github.io/goooodstuff/login');
  });

  it('preserves safe redirect paths and drops unsafe ones', () => {
    expect(
      buildOAuthCallbackUrl(
        'http://localhost:5173',
        '/',
        '/listings/pottery-ari/book',
      ),
    ).toBe(
      'http://localhost:5173/login?redirect=%2Flistings%2Fpottery-ari%2Fbook',
    );
    expect(
      buildOAuthCallbackUrl('http://localhost:5173', '/', '//evil.com'),
    ).toBe('http://localhost:5173/login');
    expect(buildOAuthCallbackUrl('http://localhost:5173', '/', '/login')).toBe(
      'http://localhost:5173/login',
    );
  });
});
