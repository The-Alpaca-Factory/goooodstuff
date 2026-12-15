// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const authState = vi.hoisted(() => ({
  session: null as unknown,
  listener: null as null | ((event: string, s: unknown) => void),
  accountFails: new Set<string>(),
}));

vi.mock('../../src/lib/supabase', () => {
  const client = {
    auth: {
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => {
        authState.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: async () => ({ data: { session: authState.session } }),
      getUser: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
  };
  return { supabase: client, getSupabase: async () => client };
});
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: async (
    _client: unknown,
    userId: string,
    onProfile: (p: unknown) => void,
  ) => {
    if (authState.accountFails.has(userId)) return {};
    const profile = { id: userId };
    onProfile(profile);
    return {
      profile,
      studio: {
        id: `studio-${userId}`,
        owner_id: userId,
        name: `Studio ${userId}`,
      },
    };
  },
  updateProfile: async () => ({ profile: null, error: null }),
}));

const { AuthProvider } = await import('../../src/store/AuthContext');
const { useAccount } = await import('../../src/store/auth');

const flush = () =>
  act(async () => void (await new Promise((r) => setTimeout(r, 5))));

let root: Root;
let container: HTMLDivElement;
let account: ReturnType<typeof useAccount>;

function Reader() {
  account = useAccount();
  return null;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  authState.session = { user: { id: 'A' } } as unknown as Session;
  authState.accountFails.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Host Studio reads after the Studio changed somewhere else', () => {
  it('reads the Studio, the Listings and an opened Listing again when the account refreshes', async () => {
    const client = createQueryClient();
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(AuthProvider, null, createElement(Reader)),
        ),
      ),
    );
    await flush();

    const reads = vi.fn(async () => ({ studio: 'new' }));
    const keys = [
      queryKeys.hostStudio('A'),
      queryKeys.hostListings('A'),
      queryKeys.hostListing('A', 'a'),
    ];
    const stops = keys.map((queryKey) => {
      client.setQueryData(queryKey, { studio: 'old' });
      return new QueryObserver(client, { queryKey, queryFn: reads }).subscribe(
        () => {},
      );
    });
    reads.mockClear();

    await act(async () => {
      await account.refreshProfileAndStudio();
    });
    await flush();
    for (const stop of stops) stop();

    expect(reads).toHaveBeenCalledTimes(3);
    for (const key of keys) {
      expect(client.getQueryData(key)).toEqual({ studio: 'new' });
    }
  });

  async function mountSignedInAs(id: string) {
    authState.session = { user: { id } } as unknown as Session;
    const client = createQueryClient();
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(AuthProvider, null, createElement(Reader)),
        ),
      ),
    );
    await flush();
  }

  it('shows nothing of User A when User B signs in and loading the account of B fails', async () => {
    await mountSignedInAs('A');
    expect(account.dbStudio?.owner_id).toBe('A');
    authState.accountFails.add('B');
    await act(async () => {
      authState.listener?.('SIGNED_IN', { user: { id: 'B' } });
    });
    await flush();
    expect(account.dbStudio).toBeNull();
    expect(account.dbProfile).toBeNull();
  });

  it('keeps the Studio on screen when a refresh for the same User fails', async () => {
    await mountSignedInAs('A');
    authState.accountFails.add('A');
    await act(async () => {
      await account.refreshProfileAndStudio();
    });
    await flush();
    expect(account.dbStudio?.owner_id).toBe('A');
    expect(account.dbProfile).not.toBeNull();
  });

  it('keeps the Studio on screen when auth-js emits a new user object for the same User ID', async () => {
    await mountSignedInAs('A');
    authState.accountFails.add('A');
    await act(async () => {
      authState.listener?.('TOKEN_REFRESHED', { user: { id: 'A' } });
    });
    await flush();
    expect(account.dbStudio?.owner_id).toBe('A');
  });
});
