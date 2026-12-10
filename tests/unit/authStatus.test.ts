import { describe, expect, it } from 'vitest';
import {
  buildLoginRedirectUrl,
  isUserSignedIn,
  requiresUserSignIn,
} from '../../src/utils/authStatus';

describe('isUserSignedIn', () => {
  it('checks the Supabase user when Supabase is configured', () => {
    expect(
      isUserSignedIn({
        isSupabaseConfigured: true,
        hasSupabaseUser: true,
        isLocalAuthenticated: false,
      }),
    ).toBe(true);
    expect(
      isUserSignedIn({
        isSupabaseConfigured: true,
        hasSupabaseUser: false,
        isLocalAuthenticated: true,
      }),
    ).toBe(false);
  });

  it('checks local auth state when Supabase is not configured', () => {
    expect(
      isUserSignedIn({
        isSupabaseConfigured: false,
        hasSupabaseUser: false,
        isLocalAuthenticated: true,
      }),
    ).toBe(true);
    expect(
      isUserSignedIn({
        isSupabaseConfigured: false,
        hasSupabaseUser: true,
        isLocalAuthenticated: false,
      }),
    ).toBe(false);
  });
});

describe('requiresUserSignIn', () => {
  it('waits while Supabase auth is still loading', () => {
    expect(
      requiresUserSignIn({
        isSupabaseConfigured: true,
        authLoading: true,
        hasSupabaseUser: false,
        isLocalAuthenticated: false,
      }),
    ).toBe(false);
  });

  it('requires sign-in for unauthenticated guests in both Supabase and local modes', () => {
    expect(
      requiresUserSignIn({
        isSupabaseConfigured: true,
        authLoading: false,
        hasSupabaseUser: false,
        isLocalAuthenticated: false,
      }),
    ).toBe(true);
    expect(
      requiresUserSignIn({
        isSupabaseConfigured: false,
        authLoading: false,
        hasSupabaseUser: false,
        isLocalAuthenticated: false,
      }),
    ).toBe(true);
  });

  it('does not require sign-in once authenticated', () => {
    expect(
      requiresUserSignIn({
        isSupabaseConfigured: true,
        authLoading: false,
        hasSupabaseUser: true,
        isLocalAuthenticated: false,
      }),
    ).toBe(false);
    expect(
      requiresUserSignIn({
        isSupabaseConfigured: false,
        authLoading: false,
        hasSupabaseUser: false,
        isLocalAuthenticated: true,
      }),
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
