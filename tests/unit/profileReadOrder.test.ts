// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileRow } from '../../src/lib/supabase';
import type { AuthSessionHandlers } from '../../src/store/authSession';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  handlers: null as unknown,
  fetchAccount: vi.fn(),
  updateProfile: vi.fn(),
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
  updateProfile: mocks.updateProfile,
}));

import { createQueryClient } from '../../src/lib/queryClient';
import { AuthProvider } from '../../src/store/AuthContext';
import {
  useAccount,
  useAuthSession,
  type AccountValue,
} from '../../src/store/auth';

type SaveResult = { profile: ProfileRow | null; error: string | null };

let root: Root;
let container: HTMLDivElement;
let account: AccountValue;
let signOut: () => Promise<void>;
let reads: Array<(name: string) => Promise<void>>;
let saves: Array<(result: SaveResult) => Promise<void>>;

function row(name: string): ProfileRow {
  return { id: 'u1', display_name: name } as ProfileRow;
}

function Probe() {
  account = useAccount();
  signOut = useAuthSession().signOutAuth;
  return null;
}

const shownName = () => account.dbProfile?.display_name ?? null;

async function startRead() {
  await act(async () => void account.refreshProfileAndStudio());
}

async function startSave() {
  await act(async () => void account.saveProfileToDb({ display_name: 'New' }));
}

beforeEach(async () => {
  reads = [];
  saves = [];
  mocks.fetchAccount.mockReset().mockImplementation(
    (_client, _id, onProfile: (p: ProfileRow) => void) =>
      new Promise((resolve) => {
        reads.push((name) =>
          act(async () => {
            onProfile(row(name));
            resolve({});
          }),
        );
      }),
  );
  mocks.updateProfile.mockReset().mockImplementation(
    () =>
      new Promise((resolve) => {
        saves.push((result) => act(async () => resolve(result)));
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
  const handlers = mocks.handlers as AuthSessionHandlers;
  await act(async () => {
    handlers.setSession({ user: { id: 'u1' } } as never);
    void handlers.hydrate('u1');
    handlers.onSettled();
  });
});

afterEach(() => {
  act(() => root.unmount());
});

const saved: SaveResult = { profile: row('New'), error: null };
const failed: SaveResult = { profile: null, error: 'offline' };

async function signIn(userId: string) {
  const handlers = mocks.handlers as AuthSessionHandlers;
  await act(async () => {
    handlers.setSession({ user: { id: userId } } as never);
    void handlers.hydrate(userId);
  });
}

describe('profile reads and saves', () => {
  it('keeps the saved profile when an older read ends after the save', async () => {
    await startSave();
    await saves[0](saved);
    expect(shownName()).toBe('New');
    await reads[0]('Old');
    expect(shownName()).toBe('New');
  });

  it('keeps the saved profile when an older read ends during the save', async () => {
    await reads[0]('First');
    await startRead();
    await startSave();
    await reads[1]('Old');
    expect(shownName()).toBe('First');
    await saves[0](saved);
    expect(shownName()).toBe('New');
  });

  it('keeps the saved profile over a read that started during the save', async () => {
    await startSave();
    await startRead();
    await saves[0](saved);
    await reads[1]('Old');
    expect(shownName()).toBe('New');
  });

  it('uses the read when the save fails, also when it ended during the save', async () => {
    await reads[0]('First');
    await startRead();
    await startSave();
    await reads[1]('Loaded');
    expect(shownName()).toBe('First');
    await saves[0](failed);
    expect(shownName()).toBe('Loaded');
  });

  it.each([
    ['works', saved, 'New'],
    ['fails', failed, 'Loaded'],
  ])(
    'shows the first profile at once during a save that %s',
    async (_label, result, name) => {
      await startSave();
      await reads[0]('Loaded');
      expect(shownName()).toBe('Loaded');
      await saves[0](result);
      expect(shownName()).toBe(name);
    },
  );

  it('uses the read when it ends after a failed save', async () => {
    await startSave();
    await saves[0](failed);
    await reads[0]('Loaded');
    expect(shownName()).toBe('Loaded');
  });

  it('uses the read when the save throws', async () => {
    mocks.updateProfile.mockRejectedValueOnce(new Error('network'));
    await act(async () => {
      await account.saveProfileToDb({ display_name: 'New' }).catch(() => {});
    });
    await reads[0]('Loaded');
    expect(shownName()).toBe('Loaded');
  });

  it('uses a read that starts after the save', async () => {
    await reads[0]('First');
    await startSave();
    await saves[0](saved);
    await startRead();
    await reads[1]('Other device');
    expect(shownName()).toBe('Other device');
  });

  it('does not bring a held profile back after sign-out', async () => {
    await reads[0]('First');
    await startRead();
    await startSave();
    await reads[1]('Loaded');
    await act(async () => signOut());
    await saves[0](failed);
    expect(shownName()).toBeNull();
  });

  it.each([
    ['after sign-out', async () => act(async () => signOut())],
    ['after a direct switch', async () => {}],
  ])(
    "ignores the earlier User's save and read when another User signs in %s",
    async (_label, leave) => {
      await startRead();
      await startSave();
      await leave();
      await signIn('u2');
      await saves[0](saved);
      expect(shownName()).toBeNull();
      await reads[2]('Second User');
      await reads[1]('Old');
      await reads[0]('Old');
      expect(shownName()).toBe('Second User');
    },
  );

  it("ignores the earlier User's save that ends after sign-out", async () => {
    await reads[0]('First');
    await startSave();
    await act(async () => signOut());
    await saves[0](saved);
    expect(shownName()).toBeNull();
  });

  it("does not hold the next User's read for the earlier User's save", async () => {
    await startSave();
    await act(async () => signOut());
    await signIn('u2');
    await reads[1]('Second User');
    expect(shownName()).toBe('Second User');
  });

  it("does not hold a read for a save that an earlier User's screen starts late", async () => {
    const staleSave = account.saveProfileToDb;
    await act(async () => signOut());
    await signIn('u2');
    await act(async () => void staleSave({ display_name: 'New' }));
    await reads[1]('Second User');
    expect(shownName()).toBe('Second User');
    await saves[0](saved);
    expect(shownName()).toBe('Second User');
  });
});
