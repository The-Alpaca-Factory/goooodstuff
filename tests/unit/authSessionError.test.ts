import { describe, expect, it } from 'vitest';
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthUnknownError,
} from '@supabase/supabase-js';
import { isInvalidAuthSessionError } from '../../src/utils/authSessionError';

describe('isInvalidAuthSessionError', () => {
  it.each(['user_not_found', 'bad_jwt'])('signs out on code %s', (code) => {
    expect(
      isInvalidAuthSessionError(new AuthApiError('x', 400, code as never)),
    ).toBe(true);
  });

  it('signs out when auth-js reports a missing session', () => {
    expect(isInvalidAuthSessionError(new AuthSessionMissingError())).toBe(true);
  });

  it('signs out on code session_not_found', () => {
    expect(
      isInvalidAuthSessionError(
        new AuthApiError('x', 400, 'session_not_found'),
      ),
    ).toBe(true);
  });

  it.each([401, 403])('signs out on status %i', (status) => {
    expect(
      isInvalidAuthSessionError(new AuthApiError('x', status, undefined)),
    ).toBe(true);
  });

  it('keeps the session on a network error', () => {
    expect(
      isInvalidAuthSessionError(new AuthRetryableFetchError('offline', 0)),
    ).toBe(false);
  });

  it('keeps the session on a retryable fetch error with a 5xx status', () => {
    expect(
      isInvalidAuthSessionError(new AuthRetryableFetchError('down', 503)),
    ).toBe(false);
  });

  it('keeps the session on a 5xx auth API error', () => {
    expect(
      isInvalidAuthSessionError(new AuthApiError('boom', 500, undefined)),
    ).toBe(false);
  });

  it('keeps the session on unknown errors and null', () => {
    expect(
      isInvalidAuthSessionError(new AuthUnknownError('?', new Error('x'))),
    ).toBe(false);
    expect(isInvalidAuthSessionError(null)).toBe(false);
    expect(isInvalidAuthSessionError(new TypeError('Failed to fetch'))).toBe(
      false,
    );
  });
});
