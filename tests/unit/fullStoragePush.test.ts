// A tab that keeps its session in memory has no saved User to go by: what it may do to the phone's subscription (#842).
import { describe, expect, it, vi } from 'vitest';
import {
  createPushClient,
  PUSH_SYNCED_KEY,
  type PushDeps,
} from '../../src/pwa/pushClient';

// One phone: its tabs share the storage and the subscription
function phone() {
  const items = new Map<string, string>();
  const subscription = {
    endpoint: 'https://push.test/1',
    options: {},
    toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn(async () => true),
  };
  // `savedId` is the saved session's User; `memory` means this tab's auth-js does not read it
  const tab = (savedId: string | null, memory: boolean) =>
    createPushClient({
      supported: () => true,
      permission: () => 'granted',
      currentRegistration: async () => ({
        pushManager: { getSubscription: async () => subscription },
      }),
      api: {
        status: async () => ({ enabled: false, publicKey: null }),
        unsubscribe: async () => 200,
      },
      storage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
      },
      storedUserId: () => (memory ? null : savedId),
      savedUserId: () => savedId,
      clearBadge: () => undefined,
    } as unknown as PushDeps);
  const saveFor = (userId: string) =>
    items.set(PUSH_SYNCED_KEY, `${userId}|${subscription.endpoint}|a`);
  const kept = () =>
    items.has(PUSH_SYNCED_KEY) &&
    subscription.unsubscribe.mock.calls.length === 0;
  const removed = () =>
    !items.has(PUSH_SYNCED_KEY) &&
    subscription.unsubscribe.mock.calls.length === 1;
  return { tab, saveFor, kept, removed };
}

async function start(
  tab: ReturnType<typeof createPushClient>,
  id: string | null,
) {
  await tab.userChanged(null, id);
  await tab.resync(id);
}

describe('the push subscription and a tab with full storage', () => {
  it('stays for the User of the saved session when the tab has no User', async () => {
    const { tab, saveFor, kept } = phone();
    saveFor('me');
    await start(tab('me', true), null);
    expect(kept()).toBe(true);
  });

  it('stays when a second tab opens beside the signed-in one', async () => {
    const { tab, saveFor, kept } = phone();
    saveFor('me');
    await start(tab('me', false), 'me');
    await start(tab('me', true), null);
    expect(kept()).toBe(true);
  });

  it('goes when another User saved it', async () => {
    const { tab, saveFor, removed } = phone();
    saveFor('someone');
    await start(tab('me', true), null);
    expect(removed()).toBe(true);
  });

  it.each(['userChanged', 'cleanupForSignOut'] as const)(
    'goes at a sign-out, with the old session still saved (%s)',
    async (way) => {
      const { tab, saveFor, removed } = phone();
      saveFor('me');
      const signedIn = tab('me', true);
      await start(signedIn, 'me');
      if (way === 'userChanged') await signedIn.userChanged('me', null);
      else await signedIn.cleanupForSignOut();
      await signedIn.resync(null);
      expect(removed()).toBe(true);
    },
  );
});
