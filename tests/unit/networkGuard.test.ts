import { afterEach, describe, expect, it, vi } from 'vitest';

describe('unit test network guard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects a call to the global fetch that no test stubbed', async () => {
    await expect(fetch('https://slip2go.invalid/api')).rejects.toThrow(
      'Unit tests must not make network calls',
    );
  });

  it.each([
    '/api/health',
    '/some/base/api/health',
    'https://app.invalid/base/api/health?x=1',
  ])('answers the health probe at %s', async (url) => {
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
  });

  it.each([
    '/api/healthy',
    '/api/health/x',
    'https://x.invalid/?p=/api/health',
  ])('still rejects %s', async (url) => {
    await expect(fetch(url)).rejects.toThrow(
      'Unit tests must not make network calls',
    );
  });

  it('puts the guard back after a test unstubs its own fetch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}')),
    );
    await expect(fetch('https://slip2go.invalid')).resolves.toBeInstanceOf(
      Response,
    );
    vi.unstubAllGlobals();
    await expect(fetch('https://slip2go.invalid')).rejects.toThrow(
      'Unit tests must not make network calls',
    );
  });
});
