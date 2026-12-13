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
