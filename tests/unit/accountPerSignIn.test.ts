// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileRow, StudioRow } from '../../src/lib/supabase';
import type { AuthSessionHandlers } from '../../src/store/authSession';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  handlers: null as unknown,
  fetchAccount: vi.fn(),
}));

vi.mock('../../src/lib/supabase', () => ({
  supabase: { auth: { signOut: vi.fn(async () => ({ error: null })) } },
}));
vi.mock('../../src/store/authSession', () => ({
  startAuthSession: (handlers: unknown) => {
    mocks.handlers = handlers;
    return () => {};
  },
}));
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: mocks.fetchAccount,
  updateProfile: vi.fn(),
}));

import { createQueryClient } from '../../src/lib/queryClient';
import { AuthProvider } from '../../src/store/AuthContext';
import {
  useAccount,
  useAuthSession,
  type AccountValue,
  type AuthSessionValue,
} from '../../src/store/auth';

interface Read {
  userId: string;
  finish: (studioName: string | null) => Promise<void>;
  fail: () => Promise<void>;
}

let root: Root;
let container: HTMLDivElement;
let account: AccountValue;
let auth: AuthSessionValue;
let reads: Read[];

function Probe() {
  account = useAccount();
  auth = useAuthSession();
  return null;
}

const handlers = () => mocks.handlers as AuthSessionHandlers;

async function signIn(userId: string) {
  await act(async () => {
    handlers().setSession({ user: { id: userId } } as never);
    void handlers().hydrate(userId);
  });
  return reads[reads.length - 1];
}

async function signOutLocally() {
  await act(async () => {
    handlers().setSession(null);
    handlers().clearAccount();
  });
}

beforeEach(async () => {
  reads = [];
  mocks.fetchAccount.mockReset().mockImplementation(
    (
      _client,
      userId: string,
      onProfile: (profile: ProfileRow | null) => void,
    ) =>
      new Promise((resolve) => {
        reads.push({
          userId,
          fail: () => act(async () => resolve({})),
          finish: (studioName) =>
            act(async () => {
              onProfile({ id: userId } as ProfileRow);
              resolve({
                studio: studioName
                  ? ({ id: `s-${userId}`, name: studioName } as StudioRow)
                  : null,
                profile: { id: userId } as ProfileRow,
              });
            }),
        });
      }),
  );
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(AuthProvider, null, createElement(Probe)),
      ),
    ),
  );
  await act(async () => handlers().onSettled());
});

afterEach(() => {
  act(() => root.unmount());
});

describe('account reads that belong to an earlier sign-in', () => {
  it('drops a Studio read for A that ends after sign-out', async () => {
    const a = await signIn('A');
    await signOutLocally();
    await a.finish('Studio A');
    expect(account.dbStudio).toBeNull();
    expect(auth.authLoading).toBe(false);
  });

  it('drops a Studio read for A that ends after B signed in', async () => {
    const a = await signIn('A');
    const b = await signIn('B');
    await a.finish('Studio A');
    expect(account.dbStudio).toBeNull();
    expect(auth.authLoading).toBe(true);
    await b.finish('Studio B');
    expect(account.dbStudio?.name).toBe('Studio B');
    expect(auth.authLoading).toBe(false);
  });

  it('keeps B loading when a late mark for A arrives', async () => {
    const a = await signIn('A');
    await signIn('B');
    await a.finish(null);
    expect(auth.authLoading).toBe(true);
  });

  it('does not let a first read for A end the loading of A signing in again (A, B, A)', async () => {
    const first = await signIn('A');
    await signIn('B');
    const second = await signIn('A');
    await first.finish('Old A');
    expect(auth.authLoading).toBe(true);
    expect(account.dbStudio).toBeNull();
    await second.finish('New A');
    expect(auth.authLoading).toBe(false);
    expect(account.dbStudio?.name).toBe('New A');
  });

  it('does not end the loading after sign-out and sign-in of A when a late mark arrives', async () => {
    const first = await signIn('A');
    await first.finish('Studio A');
    await signOutLocally();
    const late = await signIn('A');
    await first.finish('Stale');
    expect(auth.authLoading).toBe(true);
    await late.finish('Studio A');
    expect(auth.authLoading).toBe(false);
  });

  it('ignores a refresh started from a screen A opened after B signed in', async () => {
    const a = await signIn('A');
    await a.finish('Studio A');
    const staleRefresh = account.refreshProfileAndStudio;
    const b = await signIn('B');
    await act(async () => void staleRefresh());
    expect(reads).toHaveLength(2);
    await b.finish('Studio B');
    expect(account.dbStudio?.name).toBe('Studio B');
  });

  it('keeps the loaded data when the same User gets a new token', async () => {
    const a = await signIn('A');
    await a.finish('Studio A');
    await act(async () => {
      handlers().setSession({ user: { id: 'A' } } as never);
    });
    expect(account.dbStudio?.name).toBe('Studio A');
    expect(auth.authLoading).toBe(false);
  });
});

describe('the live User ID', () => {
  it('follows a User switch and sign-out, also through an old reference', async () => {
    const { getUserId } = auth;
    expect(getUserId()).toBeNull();
    await signIn('A');
    expect(getUserId()).toBe('A');
    await signIn('B');
    expect(getUserId()).toBe('B');
    await signOutLocally();
    expect(getUserId()).toBeNull();
  });
});

describe('profile status for the signed-in User', () => {
  it('is loading, then ready when the profile arrives', async () => {
    const a = await signIn('A');
    expect(account.profileStatus).toBe('loading');
    await a.finish(null);
    expect(account.profileStatus).toBe('ready');
  });

  it('is ready for a signed-out visitor', () => {
    expect(account.profileStatus).toBe('ready');
  });

  it('is failed when the read gives no profile, and Retry loads it again', async () => {
    const a = await signIn('A');
    await a.fail();
    expect(account.profileStatus).toBe('failed');
    await act(async () => void account.retryProfile());
    expect(account.profileStatus).toBe('loading');
    await reads[reads.length - 1].finish(null);
    expect(account.profileStatus).toBe('ready');
  });

  it('is loading while the account still loads even though the profile arrived', async () => {
    await act(async () => handlers().onSettled());
    await act(async () => {
      handlers().setSession({ user: { id: 'A' } } as never);
      void handlers().hydrate('A');
    });
    await act(async () => {
      mocks.fetchAccount.mock.calls[0][2]({ id: 'A' } as ProfileRow);
    });
    expect(auth.authLoading).toBe(true);
    expect(account.profileStatus).toBe('loading');
  });
});
