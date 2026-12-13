import { describe, expect, it } from 'vitest';
import {
  buildLoginRedirectUrl,
  isUserSignedIn,
  requiresUserSignIn,
} from '../../src/utils/authStatus';

describe('isUserSignedIn', () => {
  it('checks the Supabase user', () => {
    expect(isUserSignedIn({ hasSupabaseUser: true })).toBe(true);
    expect(isUserSignedIn({ hasSupabaseUser: false })).toBe(false);
  });
});

describe('requiresUserSignIn', () => {
  it('waits while Supabase auth is still loading', () => {
    expect(
      requiresUserSignIn({ authLoading: true, hasSupabaseUser: false }),
    ).toBe(false);
  });

  it('requires sign-in for unauthenticated guests', () => {
    expect(
      requiresUserSignIn({ authLoading: false, hasSupabaseUser: false }),
    ).toBe(true);
  });

  it('does not require sign-in once authenticated', () => {
    expect(
      requiresUserSignIn({ authLoading: false, hasSupabaseUser: true }),
    ).toBe(false);
  });
});

describe('buildLoginRedirectUrl', () => {
  it('encodes the target path in the redirect query param', () => {
    expect(
      buildLoginRedirectUrl('/listings/pottery-ari/book?date=2026-12-10'),
    ).toBe(
      '/login?redirect=%2Flistings%2Fpottery-ari%2Fbook%3Fdate%3D2026-12-10',
    );
  });
});
