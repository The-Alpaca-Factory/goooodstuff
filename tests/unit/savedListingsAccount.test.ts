// @vitest-environment jsdom
// Saved Listings in the User's account: the move at sign-in, a User change and failed writes (#799).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { useSavedSlice, useAppActions } from '../../src/store/appStore';
import { useToast } from '../../src/store/toast';
import { ToastProvider } from '../../src/store/ToastContext';
import { savedDevice, SAVED_MOVE_KEY } from '../../src/store/savedDevice';
import { STORAGE_KEY } from '../../src/store/persistedState';
import { useExistingAccountKeepingSaved } from '../../src/hooks/useExistingAccountKeepingSaved';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const server = vi.hoisted(() => ({
  lists: {} as Record<string, string[]>,
  gone: new Set<string>(),
  readDown: false,
  writeDown: false,
  // Holds each write until release() is called
  hold: null as Promise<void> | null,
  adds: [] as string[][],
}));

vi.mock('../../src/services/savedListingsService', () => ({
  fetchSavedSlugs: async (userId: string) =>
    server.readDown
      ? { slugs: [], error: 'down' }
      : { slugs: [...(server.lists[userId] ?? [])], error: null },
  addSavedListings: async (userId: string, slugs: string[]) => {
    await server.hold;
    if (server.writeDown) return { added: [], gone: [], error: 'down' };
    server.adds.push(slugs);
    const added = slugs.filter((s) => !server.gone.has(s));
    server.lists[userId] = [
      ...new Set([...(server.lists[userId] ?? []), ...added]),
    ];
    return {
      added,
      gone: slugs.filter((s) => server.gone.has(s)),
      error: null,
    };
  },
  removeSavedListing: async (userId: string, slug: string) => {
    await server.hold;
    if (server.writeDown) return { error: 'down' };
    server.lists[userId] = (server.lists[userId] ?? []).filter(
      (s) => s !== slug,
    );
    return { error: null };
  },
}));

const deletion = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('../../src/services/deleteEmptyUserService', () => ({
  deleteEmptyUser: () => deletion.run(),
}));

const storedSession = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock('../../src/lib/storedAuthUser', async (original) => ({
  ...(await original<typeof import('../../src/lib/storedAuthUser')>()),
  readStoredAuthUserId: () => storedSession.userId,
}));

const users = {
  A: { id: 'A', app_metadata: {} },
  B: { id: 'B', app_metadata: {} },
};

function auth(
  id: keyof typeof users | null,
  extra: Record<string, unknown> = {},
): AuthFakeValue {
  storedSession.userId = id;
  return {
    authLoading: false,
    forcedSignOutCount: 0,
    user: id ? users[id] : null,
    offlineUserId: null,
    getUserId: () => id,
    dbProfile: null,
    dbStudio: null,
    retryConnection: async () => {},
    ...extra,
  } as unknown as AuthFakeValue;
}

interface Tab {
  saved: () => string[];
  status: () => string;
  toast: () => string | null;
  toggle: (slug: string) => Promise<void>;
  toggleWithToast: (slug: string) => Promise<void>;
  leaveForOlderAccount: () => Promise<void>;
  render: (value: AuthFakeValue) => Promise<void>;
  close: () => void;
}

const open: Root[] = [];

const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function openTab(value: AuthFakeValue): Promise<Tab> {
  const root = createRoot(document.createElement('div'));
  open.push(root);
  const client = createQueryClient();
  const seen = {} as {
    slugs: string[];
    status: string;
    toast: string | null;
    toggle: (slug: string) => void;
    toggleWithToast: (slug: string) => void;
    leave: () => void;
  };
  function Reader() {
    const slice = useSavedSlice();
    seen.slugs = slice.savedSlugs;
    seen.status = slice.savedStatus;
    const { toggleSave, showToast } = useAppActions();
    seen.toggle = toggleSave;
    // As the Listing page does it
    seen.toggleWithToast = (slug) => {
      toggleSave(slug);
      showToast('Saved to your favorites');
    };
    seen.toast = useToast().toast;
    seen.leave = useExistingAccountKeepingSaved(null, () => {}).start;
    return null;
  }
  const render = async (next: AuthFakeValue) => {
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(
            AuthFake,
            { value: next },
            createElement(
              ToastProvider,
              null,
              createElement(
                QueryClientProvider,
                { client },
                createElement(AppStoreProvider, null, createElement(Reader)),
              ),
            ),
          ),
        ),
      ),
    );
    await flush();
  };
  await render(value);
  return {
    saved: () => seen.slugs,
    status: () => seen.status,
    toast: () => seen.toast,
    toggle: async (slug) => {
      await act(async () => seen.toggle(slug));
      await flush();
    },
    toggleWithToast: async (slug) => {
      await act(async () => seen.toggleWithToast(slug));
      await flush();
    },
    leaveForOlderAccount: async () => {
      await act(async () => seen.leave());
      await flush();
    },
    render,
    close: () => {
      act(() => root.unmount());
      open.splice(open.indexOf(root), 1);
    },
  };
}

async function tellThisTab() {
  await act(async () => window.dispatchEvent(new Event('storage')));
  await flush();
}

// What a tab with the frontend from before this change does: it writes only the old key
async function oldTabSaves(slugs: string[]) {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ savedSlugs: slugs }),
  );
  await tellThisTab();
}

// What another tab of this version does
async function otherTabSaves(slugs: string[]) {
  const move = JSON.parse(window.localStorage.getItem(SAVED_MOVE_KEY) ?? '{}');
  window.localStorage.setItem(
    SAVED_MOVE_KEY,
    JSON.stringify({ ...move, saved: slugs }),
  );
  await tellThisTab();
}

const onDevice = () => savedDevice.read().saved;
const claimed = () => savedDevice.read().claimed;

let release = () => {};
function holdWrites() {
  server.hold = new Promise<void>((resolve) => (release = resolve));
}

beforeEach(() => {
  window.localStorage.clear();
  savedDevice.write(() => ({ saved: [], claimed: {}, deletedUserId: null }));
  window.localStorage.clear();
  Object.assign(server, {
    lists: {},
    gone: new Set(),
    readDown: false,
    writeDown: false,
    hold: null,
    adds: [],
  });
  deletion.run.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => {
  open.splice(0).forEach((root) => act(() => root.unmount()));
});

describe('a visitor', () => {
  it('saves on the device only', async () => {
    const tab = await openTab(auth(null));
    await tab.toggle('clay');
    expect(tab.saved()).toEqual(['clay']);
    expect(tab.status()).toBe('ready');
    expect(onDevice()).toEqual(['clay']);
    expect(server.adds).toEqual([]);
  });
});

describe('the move at sign-in', () => {
  it('adds the device list to the account once, in full, and removes it from the device', async () => {
    server.lists.A = ['old', 'clay'];
    await otherTabSaves(['clay', 'soap']);
    const tab = await openTab(auth('A'));
    expect(server.lists.A).toEqual(['old', 'clay', 'soap']);
    expect(tab.saved()).toEqual(['old', 'clay', 'soap']);
    expect(onDevice()).toEqual([]);
    expect(claimed()).toEqual({});
    tab.close();
    await openTab(auth('A'));
    expect(server.adds).toEqual([['clay', 'soap']]);
  });

  it('is safe in two tabs', async () => {
    await otherTabSaves(['clay', 'soap']);
    const first = await openTab(auth('A'));
    const second = await openTab(auth('A'));
    expect(server.lists.A).toEqual(['clay', 'soap']);
    expect(first.saved()).toEqual(['clay', 'soap']);
    expect(second.saved()).toEqual(['clay', 'soap']);
    expect(onDevice()).toEqual([]);
  });

  it('keeps a slug that another tab adds while it runs', async () => {
    await otherTabSaves(['clay']);
    holdWrites();
    const tab = await openTab(auth('A'));
    await otherTabSaves(['soap']);
    await act(async () => release());
    await flush();
    expect(server.lists.A).toEqual(['clay', 'soap']);
    expect(tab.saved()).toEqual(['clay', 'soap']);
    expect(onDevice()).toEqual([]);
    expect(claimed()).toEqual({});
  });

  it('is not blocked by a slug whose Listing is gone', async () => {
    server.gone.add('deleted');
    await otherTabSaves(['deleted', 'clay']);
    const tab = await openTab(auth('A'));
    expect(server.lists.A).toEqual(['clay']);
    expect(tab.saved()).toEqual(['clay']);
    expect(claimed()).toEqual({});
  });

  it('keeps the list after a failed write and moves it at the next start', async () => {
    server.writeDown = true;
    await otherTabSaves(['clay']);
    const tab = await openTab(auth('A'));
    expect(tab.saved()).toEqual(['clay']);
    expect(claimed()).toEqual({ A: ['clay'] });
    tab.close();
    server.writeDown = false;
    await openTab(auth('A'));
    expect(server.lists.A).toEqual(['clay']);
    expect(claimed()).toEqual({});
  });

  it('waits for a confirmed User', async () => {
    await otherTabSaves(['clay']);
    const tab = await openTab(auth('A', { authLoading: true }));
    expect(onDevice()).toEqual(['clay']);
    expect(server.adds).toEqual([]);
    await tab.render(auth('A'));
    expect(server.lists.A).toEqual(['clay']);
  });
});

describe('a sign-out and a User change', () => {
  it('leave nothing of the earlier User on screen or on the device', async () => {
    server.lists = { A: ['clay'], B: ['soap'] };
    const tab = await openTab(auth('A'));
    expect(tab.saved()).toEqual(['clay']);
    await tab.render(auth(null));
    expect(tab.saved()).toEqual([]);
    expect(onDevice()).toEqual([]);
    await tab.render(auth('B'));
    expect(tab.saved()).toEqual(['soap']);
    expect(server.lists).toEqual({ A: ['clay'], B: ['soap'] });
  });

  it('keep a list that could not move for its own User only', async () => {
    server.writeDown = true;
    await otherTabSaves(['clay']);
    const tab = await openTab(auth('A'));
    await tab.render(auth(null));
    expect(tab.saved()).toEqual([]);
    server.writeDown = false;
    await tab.render(auth('B'));
    expect(tab.saved()).toEqual([]);
    expect(server.lists.B).toBeUndefined();
    await tab.render(auth('A'));
    expect(server.lists.A).toEqual(['clay']);
  });
});

describe('a tab with the older frontend', () => {
  it('moves a list from before this change', async () => {
    await oldTabSaves(['clay']);
    await openTab(auth('A'));
    expect(server.lists.A).toEqual(['clay']);
  });

  it('cannot give a moved list to the next person', async () => {
    await oldTabSaves(['clay', 'soap']);
    const tab = await openTab(auth('A'));
    await tab.toggle('soap');
    await tab.render(auth(null));
    // It writes its whole list from memory
    await oldTabSaves(['clay', 'soap']);
    expect(tab.saved()).toEqual([]);
    await tab.render(auth('B'));
    expect(tab.saved()).toEqual([]);
    expect(server.lists).toEqual({ A: ['clay'] });
  });
});

describe('storage that refuses a write', () => {
  const refuse = (...keys: string[]) => {
    const setItem = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (keys.includes(key)) throw new Error('full');
      setItem.call(this, key, value);
    });
  };
  afterEach(() => {
    vi.restoreAllMocks();
    // Drops what the tab kept in memory
    savedDevice.write(() => ({ saved: [], claimed: {} }));
  });

  const NOT_STORED =
    'Could not update your saved activities. The browser storage is full or blocked.';

  it('does not show a Listing as saved when the storage is full', async () => {
    refuse(SAVED_MOVE_KEY, STORAGE_KEY);
    const tab = await openTab(auth(null));
    await tab.toggleWithToast('clay');
    expect(tab.saved()).toEqual([]);
    expect(tab.toast()).toBe(NOT_STORED);
  });

  it('does not show a Listing as saved when the storage is blocked', async () => {
    const tab = await openTab(auth(null));
    refuse(SAVED_MOVE_KEY, STORAGE_KEY);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await tab.toggleWithToast('clay');
    expect(tab.saved()).toEqual([]);
    expect(tab.toast()).toBe(NOT_STORED);
  });

  it('keeps the heart on when the removal cannot be stored', async () => {
    await oldTabSaves(['clay']);
    refuse(SAVED_MOVE_KEY);
    const tab = await openTab(auth(null));
    await tab.toggleWithToast('clay');
    expect(tab.saved()).toEqual(['clay']);
    expect(tab.toast()).toBe(NOT_STORED);
  });

  it('removes a Listing that is only in memory', async () => {
    const tab = await openTab(auth(null));
    refuse(SAVED_MOVE_KEY, STORAGE_KEY);
    act(() => void savedDevice.write(() => ({ saved: ['clay'] })));
    expect(tab.saved()).toEqual(['clay']);
    await tab.toggleWithToast('clay');
    expect(tab.saved()).toEqual([]);
    expect(tab.toast()).toBe('Saved to your favorites');
  });

  it('keeps a list on the device, unmoved, when the claim cannot be stored', async () => {
    await oldTabSaves(['clay']);
    refuse(SAVED_MOVE_KEY);
    const tab = await openTab(auth('A'));
    expect(server.adds).toEqual([]);
    expect(tab.saved()).toEqual(['clay']);
    vi.restoreAllMocks();
    tab.close();
    await openTab(auth('A'));
    expect(server.adds).toEqual([['clay']]);
  });

  it('still moves once when only the copy for a rollback cannot be written', async () => {
    await oldTabSaves(['clay']);
    refuse(STORAGE_KEY);
    const tab = await openTab(auth('A'));
    tab.close();
    await openTab(auth('A'));
    expect(server.adds).toEqual([['clay']]);
    expect(claimed()).toEqual({});
    expect(onDevice()).toEqual([]);
  });
});

describe('the heart of a signed-in User', () => {
  it('says so when the Listing was deleted meanwhile', async () => {
    const tab = await openTab(auth('A'));
    server.gone.add('clay');
    await tab.toggle('clay');
    expect(tab.saved()).toEqual([]);
    expect(tab.toast()).toBe('This activity is no longer available.');
  });

  it('changes at once, before the account answers', async () => {
    const tab = await openTab(auth('A'));
    holdWrites();
    await tab.toggle('clay');
    expect(tab.saved()).toEqual(['clay']);
    expect(server.lists.A).toBeUndefined();
    await act(async () => release());
    await flush();
    expect(server.lists.A).toEqual(['clay']);
    expect(tab.saved()).toEqual(['clay']);
    expect(onDevice()).toEqual([]);
  });

  it.each([
    ['a save', [], 'clay'],
    ['a removal', ['clay'], 'clay'],
  ])(
    'goes back after %s that fails, with a message',
    async (_n, list, slug) => {
      server.lists.A = [...list];
      const tab = await openTab(auth('A'));
      server.writeDown = true;
      await tab.toggle(slug);
      expect(tab.saved()).toEqual(list);
      expect(tab.toast()).toBe(
        'Could not update your saved activities — please retry',
      );
    },
  );

  it('ends on the last tap', async () => {
    const tab = await openTab(auth('A'));
    holdWrites();
    await tab.toggle('clay');
    await tab.toggle('clay');
    await act(async () => release());
    await flush();
    expect(server.lists.A).toEqual([]);
    expect(tab.saved()).toEqual([]);
  });

  it('does not report an unread list as ready', async () => {
    server.readDown = true;
    const tab = await openTab(auth('A'));
    expect(tab.status()).toBe('failed');
  });

  it('saves nothing while the saved session gives no User', async () => {
    const tab = await openTab(auth(null, { offlineUserId: 'A' }));
    expect(tab.status()).toBe('failed');
    await tab.toggle('clay');
    expect(tab.saved()).toEqual([]);
    expect(onDevice()).toEqual([]);
    expect(tab.toast()).toBe(
      'Your sign-in is not confirmed yet. Check your connection and try again.',
    );
    await tab.render(auth('B'));
    expect(server.lists.B).toBeUndefined();
  });
});

describe('“I already have an account”', () => {
  // The sign-out stays open, so the deleted User is still signed in on this device
  let endSignOut = () => {};
  const signingOut = () =>
    auth('A', {
      signOutAuth: () => new Promise<void>((resolve) => (endSignOut = resolve)),
    });

  it('takes the list to the older account', async () => {
    server.lists.A = ['clay'];
    const tab = await openTab(signingOut());
    deletion.run.mockImplementation(async () => {
      expect(onDevice()).toEqual([]);
      // The empty User is deleted, with its rows
      delete server.lists.A;
      return { error: null };
    });
    await tab.leaveForOlderAccount();
    // Not while the deleted User is signed in: a User of another tab could claim it
    expect(onDevice()).toEqual([]);
    await act(async () => endSignOut());
    await flush();
    // Not claimed back by the User who is gone
    expect(onDevice()).toEqual(['clay']);
    await tab.render(auth(null));
    expect(onDevice()).toEqual(['clay']);
    expect(claimed()).toEqual({});
    expect(tab.saved()).toEqual(['clay']);
    await tab.render(auth('B'));
    expect(server.lists.B).toEqual(['clay']);
    expect(server.lists.A).toBeUndefined();
  });

  it.each([
    ['a network error', 'failed'],
    ['a User who is not empty', 'user_not_empty'],
  ])('leaves nothing on the device after %s', async (_name, error) => {
    server.lists.A = ['clay'];
    deletion.run.mockResolvedValue({ error });
    const tab = await openTab(signingOut());
    await tab.leaveForOlderAccount();
    expect(deletion.run).toHaveBeenCalledTimes(1);
    expect(onDevice()).toEqual([]);
    await tab.render(auth(null));
    expect(tab.saved()).toEqual([]);
    await tab.render(auth('B'));
    expect(server.lists.B).toBeUndefined();
  });

  it('keeps the list when the answer of the deletion is lost and the User tries again', async () => {
    server.lists.A = ['clay'];
    const tab = await openTab(signingOut());
    deletion.run.mockImplementationOnce(async () => {
      delete server.lists.A;
      return { error: 'failed' };
    });
    await tab.leaveForOlderAccount();
    expect(onDevice()).toEqual([]);
    await tab.leaveForOlderAccount();
    await act(async () => endSignOut());
    await flush();
    expect(onDevice()).toEqual(['clay']);
  });

  it('takes the list to the device when the sign-out throws', async () => {
    server.lists.A = ['clay'];
    deletion.run.mockResolvedValue({ error: null });
    const tab = await openTab(
      auth('A', {
        signOutAuth: async () => {
          throw new Error('no connection');
        },
      }),
    );
    await tab.leaveForOlderAccount();
    expect(onDevice()).toEqual(['clay']);
  });

  it('does not delete the User when the list cannot be read', async () => {
    const tab = await openTab(signingOut());
    server.readDown = true;
    await tab.leaveForOlderAccount();
    expect(deletion.run).not.toHaveBeenCalled();
  });
});
