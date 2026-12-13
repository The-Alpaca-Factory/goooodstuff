import { describe, expect, it, vi } from 'vitest';

describe('unit test network guard', () => {
  it('rejects a call to the global fetch that no test stubbed', async () => {
    await expect(fetch('https://connect.slip2go.com/api')).rejects.toThrow(
      'Unit tests must not make network calls',
    );
  });

  it('puts the guard back after a test unstubs its own fetch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}')),
    );
    await expect(fetch('https://x')).resolves.toBeInstanceOf(Response);
    vi.unstubAllGlobals();
    await expect(fetch('https://x')).rejects.toThrow(
      'Unit tests must not make network calls',
    );
  });
});
