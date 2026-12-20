import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({
  getSupabase: () =>
    Promise.resolve({
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: { access_token: 'tok' } } }),
      },
    }),
}));

const { sendFeedback } = await import('../../src/lib/feedbackApi');

const payload = {
  message: 'hi',
  honeypot: '',
  openDurationMs: 3500,
  turnstileToken: 't',
  path: '/discover',
  displayMode: 'browser' as const,
  analyticsConsent: false,
};

afterEach(() => vi.unstubAllGlobals());

describe('sendFeedback', () => {
  it.each([
    [204, 'sent'],
    [429, 'rate_limited'],
    [400, 'failed'],
    [500, 'failed'],
  ])('maps status %i to %s', async (status, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status }));
    expect(await sendFeedback(payload)).toBe(expected);
  });

  it('sends the bearer token and maps a network error to failed', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    await sendFeedback(payload);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await sendFeedback(payload)).toBe('failed');
  });
});
