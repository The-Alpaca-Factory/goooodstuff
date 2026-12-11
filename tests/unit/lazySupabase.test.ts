import { afterEach, describe, expect, it, vi } from 'vitest';

const createClient = vi.fn();

vi.mock('@supabase/supabase-js', () => ({ createClient }));

async function loadModule() {
  vi.resetModules();
  return import('../../src/lib/supabase');
}

afterEach(() => {
  vi.unstubAllEnvs();
  createClient.mockReset();
});

describe('lazy supabase client', () => {
  it('is null and rejects getSupabase when env is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const mod = await loadModule();
    expect(mod.supabase).toBeNull();
    await expect(mod.getSupabase()).rejects.toThrow('not configured');
  });

  it('does not create the client until it is used, then caches it', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://localhost:54321');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const maybeSingle = vi.fn().mockResolvedValue({ data: 1, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    createClient.mockReturnValue({ from, rpc: vi.fn(), auth: {} });
    const mod = await loadModule();
    expect(createClient).not.toHaveBeenCalled();

    const result = await mod
      .supabase!.from('profiles')
      .select('*')
      .eq('id', 'u1')
      .maybeSingle();

    expect(result).toEqual({ data: 1, error: null });
    expect(from).toHaveBeenCalledWith('profiles');
    expect(eq).toHaveBeenCalledWith('id', 'u1');
    await mod.getSupabase();
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it('looks like a client to duck-typing checks', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://localhost:54321');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const { supabase } = await loadModule();
    expect('rpc' in supabase!).toBe(true);
    expect('send' in supabase!).toBe(false);
  });

  it('turns a chunk load failure into an error result', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://localhost:54321');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    vi.resetModules();
    vi.doMock('@supabase/supabase-js', () => {
      throw new Error('Failed to fetch dynamically imported module');
    });
    const { supabase } = await import('../../src/lib/supabase');

    const query = await supabase!.from('profiles').select('*');
    expect(query.data).toBeNull();
    expect(query.error?.message).toBeTruthy();

    const session = await supabase!.auth.getSession();
    expect(session.data.session).toBeNull();
    expect(session.error?.message).toBeTruthy();
    vi.doUnmock('@supabase/supabase-js');
  });
});
