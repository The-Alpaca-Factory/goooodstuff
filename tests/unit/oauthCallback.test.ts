import { describe, expect, it } from 'vitest';
import {
  buildOAuthCallbackUrl,
  parseOAuthCallbackError,
} from '../../src/utils/oauthCallback';

describe('parseOAuthCallbackError', () => {
  it('returns null when no error params are present', () => {
    expect(parseOAuthCallbackError('', '')).toBeNull();
    expect(parseOAuthCallbackError('?redirect=%2Fbookings', '')).toBeNull();
    expect(parseOAuthCallbackError('', '#access_token=abc')).toBeNull();
  });

  it('returns a friendly message when Google sign-in is cancelled', () => {
    expect(
      parseOAuthCallbackError(
        '?error=access_denied&error_description=User+denied+access',
        '',
      ),
    ).toBe('Google sign-in was cancelled. You can try again anytime.');
    expect(parseOAuthCallbackError('', '#error=access_denied')).toBe(
      'Google sign-in was cancelled. You can try again anytime.',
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

  it('falls back to a generic message when only error code is present', () => {
    expect(parseOAuthCallbackError('?error=server_error', '')).toBe(
      'Could not complete Google sign-in. Please try again.',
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
