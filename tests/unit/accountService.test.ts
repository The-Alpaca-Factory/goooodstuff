import { describe, expect, it, vi } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';
import {
  fetchAccount,
  saveStudio,
  updateProfile,
} from '../../src/services/accountService';

const profile = { id: 'u1', display_name: 'Mint' };
const studio = { id: 's1', owner_id: 'u1', name: 'Studio' };

function readClient(opts: {
  profile?: { data: unknown; error: unknown };
  studio?: { data: unknown; error: unknown };
  rpc?: { data: unknown; error: unknown };
}) {
  const single = (r: { data: unknown; error: unknown } | undefined) => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => r ?? { data: null, error: null } }),
    }),
  });
  return {
    from: vi.fn((table: string) =>
      single(table === 'profiles' ? opts.profile : opts.studio),
    ),
    rpc: vi.fn(async () => opts.rpc ?? { data: [], error: null }),
  } as unknown as DbClient;
}

describe('fetchAccount', () => {
  it('returns the profile and the Studio with private fields', async () => {
    const client = readClient({
      profile: { data: profile, error: null },
      studio: { data: studio, error: null },
      rpc: {
        data: [{ studio_id: 's1', host_contact: 'line' }],
        error: null,
      },
    });
    const snap = await fetchAccount(client, 'u1');
    expect(snap.profile).toEqual(profile);
    expect(snap.studio).toMatchObject({ id: 's1', host_contact: 'line' });
  });

  it('reports the profile before it reads the private Studio fields', async () => {
    const order: string[] = [];
    const client = readClient({
      profile: { data: profile, error: null },
      studio: { data: studio, error: null },
    });
    (client.rpc as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        order.push('private fields');
        return { data: [], error: null };
      },
    );
    await fetchAccount(client, 'u1', () => order.push('profile'));
    expect(order).toEqual(['profile', 'private fields']);
  });

  it('returns null for a missing profile and Studio', async () => {
    const snap = await fetchAccount(readClient({}), 'u1');
    expect(snap).toEqual({ profile: null, studio: null });
  });

  it('leaves out a read that failed so the caller keeps its value', async () => {
    const snap = await fetchAccount(
      readClient({
        profile: { data: null, error: { message: 'x' } },
        studio: { data: studio, error: { message: 'y' } },
      }),
      'u1',
    );
    expect(snap).toEqual({});
  });

  it('leaves out the Studio when the private fields call fails', async () => {
    const snap = await fetchAccount(
      readClient({
        profile: { data: profile, error: null },
        studio: { data: studio, error: null },
        rpc: { data: null, error: { message: 'denied' } },
      }),
      'u1',
    );
    expect(snap).toEqual({ profile });
  });
});

function writeClient(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const m of ['update', 'insert', 'eq', 'select']) {
    chain[m] = vi.fn(() => chain);
  }
  chain.single = vi.fn(async () => result);
  return {
    client: {
      from: vi.fn(() => chain),
      rpc: vi.fn(async () => ({ data: [], error: null })),
    } as unknown as DbClient,
    chain,
  };
}

const input = {
  name: 'N',
  primary_neighborhood: 'Ari',
  teaching_categories: ['a'],
  custom_categories: [],
};

describe('updateProfile', () => {
  it('returns the updated row', async () => {
    const { client, chain } = writeClient({ data: profile, error: null });
    const res = await updateProfile(client, 'u1', { display_name: 'Mint' });
    expect(res).toEqual({ profile, error: null });
    expect(chain.update).toHaveBeenCalledWith({ display_name: 'Mint' });
    expect(chain.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('returns the error message', async () => {
    const { client } = writeClient({ data: null, error: { message: 'bad' } });
    expect(await updateProfile(client, 'u1', {})).toEqual({
      profile: null,
      error: 'bad',
    });
  });
});

describe('saveStudio', () => {
  it('updates an existing Studio and omits unset optional fields', async () => {
    const { client, chain } = writeClient({ data: studio, error: null });
    const res = await saveStudio(client, 'u1', input, true);
    expect(res.error).toBeNull();
    expect(res.studio).toMatchObject({ id: 's1' });
    expect(chain.update).toHaveBeenCalledWith({
      name: 'N',
      primary_neighborhood: 'Ari',
      teaching_categories: ['a'],
      custom_categories: [],
    });
    expect(chain.eq).toHaveBeenCalledWith('owner_id', 'u1');
    expect(chain.insert).not.toHaveBeenCalled();
  });

  it('inserts a new unverified Studio with defaults', async () => {
    const { client, chain } = writeClient({ data: studio, error: null });
    await saveStudio(client, 'u1', input, false);
    expect(chain.insert).toHaveBeenCalledWith({
      owner_id: 'u1',
      name: 'N',
      bio: '',
      primary_neighborhood: 'Ari',
      default_meeting_point: '',
      teaching_categories: ['a'],
      custom_categories: [],
      verification_status: 'unverified',
    });
  });

  it('returns a write error and a private fields error', async () => {
    const failed = writeClient({ data: null, error: { message: 'bad' } });
    expect(await saveStudio(failed.client, 'u1', input, true)).toEqual({
      studio: null,
      error: 'bad',
    });
    const ok = writeClient({ data: studio, error: null });
    (ok.client.rpc as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: null,
      error: { message: 'denied' },
    });
    expect(await saveStudio(ok.client, 'u1', input, false)).toEqual({
      studio: null,
      error: 'denied',
    });
  });
});
