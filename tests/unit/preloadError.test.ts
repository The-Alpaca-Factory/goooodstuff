import { describe, expect, it, vi } from 'vitest';

describe('a failed supabase-js import (#717)', () => {
  it('reloads for the first failure only, so a background retry keeps the form', async () => {
    const reload = vi.fn();
    const flags: boolean[] = [];
    vi.resetModules();
    vi.doMock('@supabase/supabase-js', () => {
      throw new Error('chunk');
    });
    const { getSupabase } = await import('../../src/lib/supabase');
    const { onPreloadError } = await import('../../src/pwa/preloadError');
    const deps = { online: () => true, reload };

    const first = getSupabase();
    onPreloadError(deps);
    await expect(first).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(1);

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => flags.push(true),
    }));
    const second = getSupabase();
    onPreloadError(deps);
    expect(reload).toHaveBeenCalledTimes(1);
    await second.catch(() => undefined);

    onPreloadError(deps);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('does not reload offline', async () => {
    const reload = vi.fn();
    const { onPreloadError } = await import('../../src/pwa/preloadError');
    onPreloadError({ online: () => false, reload });
    expect(reload).not.toHaveBeenCalled();
  });
});
