// @vitest-environment jsdom
// A server error with an empty body must not read as success (#727).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let answer: () => Response;

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://proj.supabase.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.resetModules();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answer()),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const read = async () => {
  const { fetchPublishedListingBySlug } =
    await import('../../src/services/listingsService');
  return fetchPublishedListingBySlug('pottery');
};

describe('a database read that fails', () => {
  it.each([
    ['an empty body', 500, ''],
    ['a blank body', 502, '\n'],
    ['a JSON body with no message', 504, '{}'],
    ['an empty message', 500, '{"message":""}'],
  ])('has an error text with %s', async (_name, status, body) => {
    answer = () => new Response(body, { status });
    const { error } = await read();
    expect(error).toBe(`The server returned an error (${status}).`);
  });

  it('keeps the message the server sent', async () => {
    answer = () => new Response('{"message":"JWT expired"}', { status: 401 });
    expect((await read()).error).toBe('JWT expired');
  });

  it('fails a query through unwrapService', async () => {
    answer = () => new Response('', { status: 500 });
    const { unwrapService } = await import('../../src/lib/queryResult');
    await expect(unwrapService(read())).rejects.toThrow('(500)');
  });

  it('never shows that text to a User', async () => {
    const message = 'The server returned an error (500).';
    const { hostErrorText } = await import('../../src/i18n/hostText');
    const { reviewErrorText } =
      await import('../../src/components/listing/reviewText');
    const { knownBookingError } =
      await import('../../src/components/booking/bookingText');
    const { authMessageKey } = await import('../../src/utils/authMessageKey');
    const { errorKey } = await import('../../src/utils/errorKey');
    const { adminErrorKey } =
      await import('../../src/components/admin/adminErrorKey');
    expect(hostErrorText(message, 'fallback')).toBe('fallback');
    expect(reviewErrorText(message)).not.toContain('(500)');
    expect(knownBookingError(message, 'fallback')).toBe('fallback');
    expect(authMessageKey(message).key).toBe('common:errors.generic');
    expect(errorKey(message)).toBe('errors.generic');
    expect(adminErrorKey(message, 'error.loadFailed')).toBe('error.loadFailed');
  });

  it('leaves a success alone', async () => {
    answer = () => new Response('[]', { status: 200 });
    expect(await read()).toEqual({ listing: null, error: null });
  });
});
