import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './helpers/supabaseTestClients';

describe('T12 (#263): lazy supabase facade against the local stack', () => {
  let facade: NonNullable<
    (typeof import('../../src/lib/supabase'))['supabase']
  >;

  beforeAll(async () => {
    vi.stubEnv('VITE_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', SUPABASE_ANON_KEY);
    vi.resetModules();
    const mod = await import('../../src/lib/supabase');
    if (!mod.supabase) throw new Error('facade is not configured');
    facade = mod.supabase;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('runs from().select().eq().maybeSingle()', async () => {
    const { data, error } = await facade
      .from('public_listings')
      .select('id')
      .eq('slug', `t12-${crypto.randomBytes(4).toString('hex')}`)
      .maybeSingle();
    expect(error).toBeNull();
    expect(data).toBeNull();
  });

  it('runs rpc and returns the server error shape', async () => {
    const { error } = await facade.rpc('get_studio_private_fields', {
      p_studio_ids: [crypto.randomUUID()],
    });
    expect(error?.message).toBeTruthy();
    expect(error?.message).not.toContain('Failed to fetch');
  });

  it('runs auth.getSession()', async () => {
    const { data, error } = await facade.auth.getSession();
    expect(error).toBeNull();
    expect(data.session).toBeNull();
  });
});
