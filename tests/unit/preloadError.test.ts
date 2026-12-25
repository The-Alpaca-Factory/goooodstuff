import { describe, expect, it, vi } from 'vitest';

describe('a failed supabase-js import (#717)', () => {
  it('reloads for the first failure only, so a background retry keeps the form', async () => {
    const reload = vi.fn(() => true);
    const flags: boolean[] = [];
    vi.resetModules();
    vi.doMock('@supabase/supabase-js', () => {
      throw new Error('chunk');
    });
    const { getSupabase } = await import('../../src/lib/supabase');
    const { onPreloadError } = await import('../../src/pwa/preloadError');
    const deps = { online: () => true, reload, error: new Error('chunk') };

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
    const reload = vi.fn(() => true);
    const { onPreloadError } = await import('../../src/pwa/preloadError');
    onPreloadError({
      online: () => false,
      reload,
      error: new Error('chunk'),
    });
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('reporting a failed chunk (#764)', () => {
  async function load() {
    vi.resetModules();
    const { onPreloadError } = await import('../../src/pwa/preloadError');
    const { isHandledError } = await import('../../src/utils/handledErrors');
    return { onPreloadError, isHandledError };
  }

  it('does not report a chunk whose failure reloads the page', async () => {
    const { onPreloadError, isHandledError } = await load();
    const error = new TypeError('Importing a module script failed.');
    onPreloadError({ online: () => true, reload: () => true, error });
    expect(isHandledError(error)).toBe(true);
  });

  it('does not report a second chunk that fails while the page reloads', async () => {
    const { onPreloadError, isHandledError } = await load();
    const reload = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const second = new TypeError('second');
    onPreloadError({ online: () => true, reload, error: new TypeError('1') });
    onPreloadError({ online: () => true, reload, error: second });
    expect(isHandledError(second)).toBe(true);
  });

  it('reports a chunk when the loop guard refuses the reload', async () => {
    const { onPreloadError, isHandledError } = await load();
    const error = new TypeError('still broken after the reload');
    onPreloadError({ online: () => true, reload: () => false, error });
    expect(isHandledError(error)).toBe(false);
  });
});
