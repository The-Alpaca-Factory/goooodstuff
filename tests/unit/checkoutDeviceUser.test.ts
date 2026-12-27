// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthSessionHandlers } from '../../src/store/authSession';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  handlers: null as unknown,
  storedId: null as string | null,
}));

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
}));
vi.mock('../../src/pwa/pushClient', () => ({
  pushClient: { cleanupForSignOut: vi.fn(async () => {}) },
}));
vi.mock('../../src/store/authSession', () => ({
  startAuthSession: (handlers: unknown) => {
    mocks.handlers = handlers;
    return () => {};
  },
}));
vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: () => mocks.storedId,
  removeStoredAuthSession: () => false,
}));
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: vi.fn(async () => ({})),
  updateProfile: vi.fn(),
}));

import {
  confirmDeviceUser,
  readDeviceUser,
} from '../../src/checkout/checkoutOwner';
import {
  holdCheckout,
  readCheckout,
  resumeCheckout,
} from '../../src/checkout/checkout';
import { supabase } from '../../src/lib/supabase';
import { createQueryClient } from '../../src/lib/queryClient';
import { AuthProvider } from '../../src/store/AuthContext';
import { useAuthSession } from '../../src/store/auth';
import { saveGuestHandoff } from '../../src/checkout/guestHandoff';
import {
  createListingNavState,
  getGuestDetails,
} from '../../shared/utils/navigation';

let root: Root;
let signOutAuth: () => Promise<void>;
function Probe() {
  signOutAuth = useAuthSession().signOutAuth;
  return null;
}
const handlers = () => mocks.handlers as AuthSessionHandlers;
const settle = () => act(async () => handlers().onSettled());

beforeEach(async () => {
  localStorage.clear();
  mocks.storedId = null;
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(AuthProvider, null, createElement(Probe)),
      ),
    ),
  );
  confirmDeviceUser('a');
});

afterEach(() => act(() => root.unmount()));

describe('a session that ended while the app was closed (#784)', () => {
  it('ends the recorded User once auth settles with nobody', async () => {
    await settle();
    expect(readDeviceUser()).toBeNull();
  });

  it('keeps the User while their saved session is unresolved', async () => {
    mocks.storedId = 'a';
    await settle();
    expect(readDeviceUser()).toBe('a');
  });

  it('keeps the User who is signed in', async () => {
    await act(async () =>
      handlers().setSession({ user: { id: 'a' } } as never),
    );
    await settle();
    expect(readDeviceUser()).toBe('a');
  });
});

describe('sign-out chosen in the app (#784)', () => {
  it('removes the saved copy', async () => {
    saveGuestHandoff('/p', { name: 'Ann', ownerId: 'a' });
    expect(localStorage.getItem('goooodstuff_guest_handoff_v2')).not.toBeNull();
    await act(() => signOutAuth());
    expect(localStorage.getItem('goooodstuff_guest_handoff_v2')).toBeNull();
  });

  it('removes the details behind each history entry (#830)', async () => {
    const state = createListingNavState('/discover', {
      name: 'Ann',
      ownerId: 'a',
    });
    await act(() => signOutAuth());
    expect(getGuestDetails(state)).toEqual({});
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Ann');
  });

  it('removes what another tab saved while the sign-out waited (#830)', async () => {
    const key = 'goooodstuff_checkout_details_v1';
    let state: unknown;
    let otherTab = '';
    vi.mocked(supabase.auth.signOut).mockImplementationOnce(async () => {
      state = createListingNavState('/discover', { name: 'Ann', ownerId: 'a' });
      otherTab = sessionStorage.getItem(key)!;
      return { error: null };
    });
    await act(() => signOutAuth());
    expect(otherTab).toContain('Ann');
    // The other tab has its own storage, so only the sign-out mark can tell it
    sessionStorage.setItem(key, otherTab);
    expect(getGuestDetails(state)).toEqual({});
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('keeps later details through a reload when storage was full at first (#830)', async () => {
    let full = true;
    const setItem = Storage.prototype.setItem;
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key, value) {
        if (full && this === localStorage) throw new Error('full');
        setItem.call(this, key, value);
      });
    // The end of the session frees the room that its token took
    vi.mocked(supabase.auth.signOut).mockImplementationOnce(async () => {
      full = false;
      return { error: null };
    });
    await act(() => signOutAuth());
    spy.mockRestore();
    const guest = { name: 'Typed later' };
    const state = createListingNavState('/discover', guest);
    vi.resetModules();
    const reloaded = await import('../../shared/utils/navigation');
    expect(reloaded.getGuestDetails(state)).toEqual(guest);
  });

  it('leaves what “I already have an account” hands over (#830)', async () => {
    const path = '/listings/yoga/review';
    saveGuestHandoff(path, { name: 'Ann' }, localStorage, Date.now(), 'n1');
    const restore = holdCheckout(`${path}?handoff=n1`);
    await act(() => signOutAuth());
    restore();
    const location = { pathname: path, search: '?handoff=n1', state: null };
    const guest = readCheckout(location);
    expect(guest.name).toBe('Ann');
    const resumed = resumeCheckout(location, guest);
    expect(getGuestDetails(resumed?.state).name).toBe('Ann');
  });

  it('keeps them when the session ends by itself (#830)', async () => {
    const guest = { name: 'Ann', ownerId: 'a' };
    const state = createListingNavState('/discover', guest);
    await act(async () => {
      handlers().setSession({ user: { id: 'a' } } as never);
      handlers().setSession(null);
      handlers().clearAccount();
      handlers().onSettled();
    });
    expect(getGuestDetails(state)).toEqual(guest);
  });
});

describe('the recorded User follows the session (#784)', () => {
  const record = () =>
    JSON.parse(localStorage.getItem('goooodstuff_checkout_user')!) as {
      userId: string | null;
      epoch: string;
    };
  const session = (id: string | null) =>
    act(async () =>
      handlers().setSession(id ? ({ user: { id } } as never) : null),
    );

  it('records each sign-in and sign-out, with a new epoch', async () => {
    localStorage.clear();
    await session('a');
    const first = record();
    expect(first.userId).toBe('a');
    await session(null);
    const out = record();
    expect(out.userId).toBeNull();
    expect(out.epoch).not.toBe(first.epoch);
    await session('b');
    // Nobody was recorded, so what a visitor typed meanwhile stays theirs
    expect(record()).toEqual({ userId: 'b', epoch: out.epoch });
    await session('a');
    expect(record().userId).toBe('a');
    expect(record().epoch).not.toBe(out.epoch);
  });
});
