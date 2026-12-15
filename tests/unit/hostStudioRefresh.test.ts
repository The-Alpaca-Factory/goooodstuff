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

const authState = vi.hoisted(() => ({ session: null as unknown }));

vi.mock('../../src/lib/supabase', () => {
  const client = {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      getSession: async () => ({ data: { session: authState.session } }),
      getUser: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
  };
  return { supabase: client, getSupabase: async () => client };
});
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: async () => ({}),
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
});
