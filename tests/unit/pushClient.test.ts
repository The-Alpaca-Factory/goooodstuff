import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PUSH_SYNCED_KEY,
  SIGN_OUT_CLEANUP_MS,
  createPushClient,
  derivePushState,
  getPageCardKind,
  shouldShowPushCard,
  type PermissionValue,
  type PushApi,
  type PushDeps,
  type PushEvent,
  type PushStateInput,
  type SubscriptionLike,
} from '../../src/pwa/pushClient';

const KEY_BYTES = new Uint8Array(65).fill(4);
const PUBLIC_KEY = btoa(String.fromCharCode(...KEY_BYTES))
  .replaceAll('+', '-')
  .replaceAll('/', '_')
  .replaceAll('=', '');

const on: PushStateInput = {
  statusEnabled: true,
  supported: true,
  platform: 'chromium',
  standalone: false,
  permission: 'granted',
  subscribed: true,
};

describe('derivePushState', () => {
  it('covers the five states', () => {
    expect(derivePushState({ ...on, statusEnabled: false })).toBe(
      'unsupported',
    );
    expect(derivePushState({ ...on, supported: false })).toBe('unsupported');
    expect(derivePushState({ ...on, platform: 'ios' })).toBe('needs-install');
    expect(
      derivePushState({ ...on, permission: 'default', subscribed: false }),
    ).toBe('off');
    expect(
      derivePushState({ ...on, permission: 'granted', subscribed: false }),
    ).toBe('off');
    expect(derivePushState(on)).toBe('on');
    expect(derivePushState({ ...on, permission: 'denied' })).toBe('blocked');
  });

  it('lets iOS in the Installed App use push', () => {
    expect(derivePushState({ ...on, platform: 'ios', standalone: true })).toBe(
      'on',
    );
  });

  it('shows nothing when the Worker has push off, even on iOS', () => {
    expect(
      derivePushState({ ...on, platform: 'ios', statusEnabled: false }),
    ).toBe('unsupported');
  });
});

describe('shouldShowPushCard', () => {
  const base = {
    state: 'off' as const,
    closedUntil: 0,
    now: 1000,
    installCardVisible: false,
    consentPromptOpen: false,
  };

  it('shows only for the off state', () => {
    expect(shouldShowPushCard(base)).toBe(true);
    for (const state of [
      'unsupported',
      'needs-install',
      'on',
      'blocked',
    ] as const) {
      expect(shouldShowPushCard({ ...base, state })).toBe(false);
    }
  });

  it('stays hidden for 30 days after a close', () => {
    expect(shouldShowPushCard({ ...base, closedUntil: 2000 })).toBe(false);
    expect(shouldShowPushCard({ ...base, closedUntil: 1000 })).toBe(true);
  });

  it('never shows with the install card or the analytics consent prompt', () => {
    expect(shouldShowPushCard({ ...base, installCardVisible: true })).toBe(
      false,
    );
    expect(shouldShowPushCard({ ...base, consentPromptOpen: true })).toBe(
      false,
    );
  });
});

describe('getPageCardKind', () => {
  it('follows the push state', () => {
    expect(getPageCardKind('off', false)).toBe('offer');
    expect(getPageCardKind('needs-install', false)).toBe('install');
    expect(getPageCardKind('blocked', false)).toBe('blocked');
    expect(getPageCardKind('on', false)).toBeNull();
    expect(getPageCardKind('unsupported', false)).toBeNull();
  });

  it('waits for the analytics consent prompt', () => {
    for (const state of ['off', 'needs-install', 'blocked'] as const) {
      expect(getPageCardKind(state, true)).toBeNull();
    }
  });
});

function fakeSub(
  endpoint = 'https://fcm.googleapis.com/wp/one',
): SubscriptionLike {
  return {
    endpoint,
    options: { applicationServerKey: KEY_BYTES.buffer },
    toJSON: () => ({ keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }),
    unsubscribe: vi.fn(async () => true),
  };
}

type Client = ReturnType<typeof createPushClient>;

function setup(
  over: {
    permission?: PermissionValue;
    requested?: PermissionValue;
    existing?: SubscriptionLike | null;
    api?: Partial<PushApi>;
    platform?: PushDeps['platform'];
  } = {},
) {
  let permission: PermissionValue = over.permission ?? 'default';
  let current: SubscriptionLike | null = over.existing ?? null;
  const store = new Map<string, string>();
  const requestPermission = vi.fn(async () => {
    permission = over.requested ?? 'granted';
    return permission;
  });
  const subscribe = vi.fn(async () => (current = fakeSub()));
  const api: PushApi = {
    status: vi.fn(async () => ({ enabled: true, publicKey: PUBLIC_KEY })),
    subscribe: vi.fn(async () => 200),
    unsubscribe: vi.fn(async () => 200),
    ...over.api,
  };
  const shown = { close: vi.fn() };
  const clearBadge = vi.fn();
  const registration = {
    getNotifications: vi.fn(async () => [shown]),
    pushManager: { getSubscription: vi.fn(async () => current), subscribe },
  };
  const session: { user: string | null } = { user: null };
  const client = createPushClient({
    supported: () => true,
    platform: over.platform ?? (() => 'chromium'),
    standalone: () => false,
    permission: () => permission,
    requestPermission,
    currentRegistration: async () => registration,
    readyRegistration: async () => registration,
    api,
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    },
    deviceLabel: () => 'Test phone',
    clearBadge,
    storedUserId: () => session.user,
    now: () => 0,
  });
  const events: PushEvent[] = [];
  client.subscribeEvents((e) => events.push(e));
  return {
    client,
    requestPermission,
    subscribe,
    api,
    store,
    events,
    registration,
    shown,
    clearBadge,
    session,
  };
}

describe('the system permission request', () => {
  it('is never made without a tap', async () => {
    const { client, requestPermission } = setup();
    await client.readState();
    await client.resync('u1');
    await client.cleanupForSignOut();
    await client.disable();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('opens from enable(), which a tap calls', async () => {
    const { client, requestPermission, events } = setup();
    expect(await client.enable('ticket', 'u1')).toEqual({ ok: true });
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(events.map((e) => e.type)).toEqual([
      'permission_requested',
      'permission_result',
      'enabled',
    ]);
  });

  it('does not subscribe when the User says no', async () => {
    const { client, subscribe, api } = setup({ requested: 'denied' });
    expect(await client.enable('profile', 'u1')).toEqual({
      ok: false,
      reason: 'denied',
    });
    expect(subscribe).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it('treats a dismissed prompt as not decided', async () => {
    const { client } = setup({ requested: 'default' });
    expect(await client.enable('profile', 'u1')).toEqual({
      ok: false,
      reason: 'dismissed',
    });
  });
});

describe('enable', () => {
  it('saves the subscription with its keys and the device label', async () => {
    const { client, api } = setup();
    await client.enable('ticket', 'u1');
    expect(api.subscribe).toHaveBeenCalledWith({
      endpoint: 'https://fcm.googleapis.com/wp/one',
      keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
      deviceLabel: 'Test phone',
    });
  });

  it('removes a new subscription when the save fails', async () => {
    const { client, api, registration } = setup({
      api: { subscribe: vi.fn(async () => 500) },
    });
    expect(await client.enable('ticket', 'u1')).toEqual({
      ok: false,
      reason: 'failed',
    });
    const sub = await registration.pushManager.getSubscription();
    expect(sub?.unsubscribe).toHaveBeenCalled();
    expect(api.subscribe).toHaveBeenCalledOnce();
  });

  it('takes a new endpoint when the Worker answers 409', async () => {
    const results = [409, 200];
    const { client, api, subscribe } = setup({
      api: { subscribe: vi.fn(async () => results.shift() ?? 200) },
    });
    expect(await client.enable('ticket', 'u1')).toEqual({ ok: true });
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(api.subscribe).toHaveBeenCalledTimes(2);
  });

  it('replaces a subscription made with another key', async () => {
    const old = fakeSub();
    old.options = { applicationServerKey: new Uint8Array(65).fill(9).buffer };
    const { client, subscribe } = setup({
      permission: 'granted',
      existing: old,
    });
    await client.enable('profile', 'u1');
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalledOnce();
  });
});

describe('readState', () => {
  it('reports on only with permission and a subscription', async () => {
    expect(
      await setup({
        permission: 'granted',
        existing: fakeSub(),
      }).client.readState(),
    ).toBe('on');
    expect(await setup({ permission: 'granted' }).client.readState()).toBe(
      'off',
    );
    expect(await setup({ permission: 'denied' }).client.readState()).toBe(
      'blocked',
    );
    expect(await setup({ platform: () => 'ios' }).client.readState()).toBe(
      'needs-install',
    );
  });

  it('reports unsupported when the status route fails', async () => {
    const { client } = setup({
      api: { status: vi.fn(async () => Promise.reject(new Error('down'))) },
    });
    expect(await client.readState()).toBe('unsupported');
  });
});

describe('disable', () => {
  it('deletes the saved row, then the phone subscription', async () => {
    const sub = fakeSub();
    const { client, api } = setup({ permission: 'granted', existing: sub });
    expect(await client.disable()).toBe(true);
    expect(api.unsubscribe).toHaveBeenCalledWith(sub.endpoint);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('keeps the phone subscription when the Worker fails', async () => {
    const sub = fakeSub();
    const { client } = setup({
      permission: 'granted',
      existing: sub,
      api: { unsubscribe: vi.fn(async () => 500) },
    });
    expect(await client.disable()).toBe(false);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });
});

describe('sign-out clean-up', () => {
  afterEach(() => vi.useRealTimers());

  it('removes the row and the phone subscription', async () => {
    const sub = fakeSub();
    const { client, api, store } = setup({
      permission: 'granted',
      existing: sub,
    });
    store.set(PUSH_SYNCED_KEY, 'x');
    await client.cleanupForSignOut();
    expect(api.unsubscribe).toHaveBeenCalledWith(sub.endpoint);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('does nothing for a phone with no subscription', async () => {
    const { client, api } = setup({ permission: 'granted' });
    await client.cleanupForSignOut();
    expect(api.unsubscribe).not.toHaveBeenCalled();
  });

  it('finishes in 2 seconds when the Worker does not answer, with the phone subscription removed', async () => {
    vi.useFakeTimers();
    const sub = fakeSub();
    const { client } = setup({
      permission: 'granted',
      existing: sub,
      api: { unsubscribe: vi.fn(() => new Promise<number>(() => {})) },
    });
    let done = false;
    const pending = client.cleanupForSignOut().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(SIGN_OUT_CLEANUP_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(done).toBe(true);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('still finishes and removes the phone subscription when the request throws', async () => {
    const sub = fakeSub();
    const { client } = setup({
      permission: 'granted',
      existing: sub,
      api: {
        unsubscribe: vi.fn(async () => Promise.reject(new Error('offline'))),
      },
    });
    await client.cleanupForSignOut();
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe('resync at start-up', () => {
  it('saves a subscription that the push service replaced, once', async () => {
    const { client, api, store } = setup({
      permission: 'granted',
      existing: fakeSub(),
    });
    store.set(PUSH_SYNCED_KEY, 'u1|https://fcm.googleapis.com/wp/old|x');
    await client.resync('u1');
    await client.resync('u1');
    expect(api.subscribe).toHaveBeenCalledOnce();
  });

  it('does nothing without permission, without a subscription or without a marker', async () => {
    const a = setup({ permission: 'default', existing: fakeSub() });
    a.store.set(PUSH_SYNCED_KEY, 'u1|old|x');
    await a.client.resync('u1');
    const b = setup({ permission: 'granted' });
    b.store.set(PUSH_SYNCED_KEY, 'u1|old|x');
    await b.client.resync('u1');
    const c = setup({ permission: 'granted', existing: fakeSub() });
    await c.client.resync('u1');
    for (const t of [a, b, c]) expect(t.api.subscribe).not.toHaveBeenCalled();
  });

  it('cold start: drops the subscription and saves nothing when another User is signed in', async () => {
    const sub = fakeSub();
    const { client, api, store } = setup({
      permission: 'granted',
      existing: sub,
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.resync('u2');
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('cold start: drops the subscription when nobody is signed in any more', async () => {
    const sub = fakeSub();
    const { client, api, store } = setup({
      permission: 'granted',
      existing: sub,
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.resync(null);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('cold start: keeps the marker to retry when the unsubscribe fails', async () => {
    const sub = fakeSub();
    sub.unsubscribe.mockRejectedValueOnce(new Error('failed'));
    const { client, api, store } = setup({
      permission: 'granted',
      existing: sub,
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.resync(null);
    expect(store.has(PUSH_SYNCED_KEY)).toBe(true);
    await client.resync(null);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(2);
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });
});

describe('the signed-in User changes without the sign-out button', () => {
  it('removes the phone subscription when the User id goes from A to null', async () => {
    const sub = fakeSub();
    const { client, store } = setup({ permission: 'granted', existing: sub });
    store.set(PUSH_SYNCED_KEY, 'x');
    await client.userChanged('A', null);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('removes it when the User id goes from A to B', async () => {
    const sub = fakeSub();
    const { client } = setup({ permission: 'granted', existing: sub });
    await client.userChanged('A', 'B');
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
  });

  it('does nothing at first sign-in, with the same User, or when run twice', async () => {
    const sub = fakeSub();
    const { client } = setup({ permission: 'granted', existing: sub });
    await client.userChanged(null, 'A');
    await client.userChanged('A', 'A');
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    await client.userChanged('A', null);
    await client.userChanged('A', null);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe('a failed removal of the subscription (#789)', () => {
  it.each([
    ['rejects', () => Promise.reject(new Error('failed'))],
    ['answers false', () => Promise.resolve(false)],
  ])('tries again at the next start when unsubscribe %s', async (_, fail) => {
    const sub = fakeSub();
    vi.mocked(sub.unsubscribe).mockImplementationOnce(fail);
    const { client, store } = setup({
      permission: 'granted',
      existing: sub,
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.userChanged('u1', null);
    expect(store.has(PUSH_SYNCED_KEY)).toBe(true);
    await client.resync(null);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(2);
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('leaves a marker to retry when there was none', async () => {
    const sub = fakeSub();
    vi.mocked(sub.unsubscribe).mockRejectedValueOnce(new Error('failed'));
    const { client, store } = setup({ permission: 'granted', existing: sub });
    await client.userChanged('u1', 'u2');
    await client.resync('u2');
    expect(sub.unsubscribe).toHaveBeenCalledTimes(2);
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('keeps the marker when the removal at sign-out fails', async () => {
    const sub = fakeSub();
    vi.mocked(sub.unsubscribe).mockRejectedValueOnce(new Error('failed'));
    const { client, store } = setup({ permission: 'granted', existing: sub });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.cleanupForSignOut();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(true);
    await client.resync(null);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(2);
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const stopped = { ok: false, reason: 'dismissed' };

describe('the User changes while turning push on (#789)', () => {
  it.each([
    ['another User signs in', (c: Client) => c.userChanged('u1', 'u2')],
    ['the User signs out', (c: Client) => c.cleanupForSignOut()],
  ])('subscribes nothing when %s first', async (_, change) => {
    const status = deferred<{ enabled: boolean; publicKey: string }>();
    const { client, api, subscribe, store, events } = setup({
      permission: 'granted',
      api: { status: vi.fn(() => status.promise) },
    });
    const pending = client.enable('profile', 'u1');
    await change(client);
    status.resolve({ enabled: true, publicKey: PUBLIC_KEY });
    expect(await pending).toEqual(stopped);
    expect(subscribe).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
    expect(events.map((e) => e.type)).not.toContain('enabled');
  });

  it('drops a new subscription when the change comes while the phone subscribes', async () => {
    const made = deferred<SubscriptionLike>();
    const sub = fakeSub();
    const { client, api, subscribe, store } = setup({ permission: 'granted' });
    subscribe.mockReturnValueOnce(made.promise);
    const pending = client.enable('profile', 'u1');
    await tick();
    await client.userChanged('u1', 'u2');
    made.resolve(sub);
    expect(await pending).toEqual(stopped);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('does not mark the phone when the change comes during the save', async () => {
    const saved = deferred<number>();
    const { client, store, registration } = setup({
      permission: 'granted',
      api: { subscribe: vi.fn(() => saved.promise) },
    });
    const pending = client.enable('profile', 'u1');
    await tick();
    const sub = (await registration.pushManager.getSubscription())!;
    await client.userChanged('u1', 'u2');
    saved.resolve(200);
    expect(await pending).toEqual(stopped);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(store.has(PUSH_SYNCED_KEY)).toBe(false);
  });

  it('leaves the subscription that the next User saved meanwhile', async () => {
    const saved = deferred<number>();
    const { client, store, registration } = setup({
      permission: 'granted',
      api: { subscribe: vi.fn(() => saved.promise) },
    });
    const pending = client.enable('profile', 'u1');
    await tick();
    const sub = (await registration.pushManager.getSubscription())!;
    await client.userChanged('u1', 'u2');
    vi.mocked(sub.unsubscribe).mockClear();
    store.set(PUSH_SYNCED_KEY, 'u2|x|y');
    saved.resolve(200);
    await pending;
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(store.get(PUSH_SYNCED_KEY)).toBe('u2|x|y');
  });

  it('does not save at start-up when the User changes first', async () => {
    const status = deferred<{ enabled: boolean; publicKey: string }>();
    const { client, api, store } = setup({
      permission: 'granted',
      existing: fakeSub(),
      api: { status: vi.fn(() => status.promise) },
    });
    store.set(PUSH_SYNCED_KEY, 'u1|old|x');
    const pending = client.resync('u1');
    await client.userChanged('u1', 'u2');
    status.resolve({ enabled: true, publicKey: PUBLIC_KEY });
    await pending;
    expect(api.subscribe).not.toHaveBeenCalled();
  });
});

describe('shown notifications and the app icon badge (#789)', () => {
  it.each([
    ['a User change', (c: Client) => c.userChanged('u1', 'u2')],
    ['the sign-out button', (c: Client) => c.cleanupForSignOut()],
    ['a change seen at start-up', (c: Client) => c.resync(null)],
  ])('are cleared at %s', async (_, change) => {
    const { client, store, shown, clearBadge } = setup({
      permission: 'granted',
      existing: fakeSub(),
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await change(client);
    expect(shown.close).toHaveBeenCalled();
    expect(clearBadge).toHaveBeenCalled();
  });

  it('are kept for the same User', async () => {
    const { client, store, shown, clearBadge } = setup({
      permission: 'granted',
      existing: fakeSub(),
    });
    store.set(PUSH_SYNCED_KEY, 'u1|x|y');
    await client.userChanged('u1', 'u1');
    await client.userChanged(null, 'u1');
    await client.resync('u1');
    expect(shown.close).not.toHaveBeenCalled();
    expect(clearBadge).not.toHaveBeenCalled();
  });
});

describe('a tab that learns of a User change late (#789)', () => {
  async function lateTab() {
    const sub = fakeSub();
    const t = setup({ permission: 'granted', existing: sub });
    await t.client.resync('u1');
    // In another tab u2 has signed in and turned push on
    t.session.user = 'u2';
    t.store.set(PUSH_SYNCED_KEY, 'u2|x|y');
    return { ...t, sub };
  }

  it.each([
    ['a change to u2', (c: Client) => c.userChanged('u1', 'u2')],
    ['a sign-out of u1', (c: Client) => c.userChanged('u1', null)],
    ['the start-up sync with nobody', (c: Client) => c.resync(null)],
    ['the start-up sync with u1', (c: Client) => c.resync('u1')],
    ['the sign-out button', (c: Client) => c.cleanupForSignOut()],
  ])('leaves the push of u2 at %s', async (_, late) => {
    const { client, sub, store, shown, api, clearBadge } = await lateTab();
    await late(client);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(api.unsubscribe).not.toHaveBeenCalled();
    expect(shown.close).not.toHaveBeenCalled();
    expect(clearBadge).not.toHaveBeenCalled();
    expect(store.get(PUSH_SYNCED_KEY)).toBe('u2|x|y');
  });

  it('still removes the push of u2 once u2 is signed out too', async () => {
    const { client, sub, session } = await lateTab();
    session.user = null;
    await client.userChanged('u1', null);
    await client.resync(null);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('removes the push at the sign-out of the User this tab shows', async () => {
    const sub = fakeSub();
    const { client, store, session } = setup({
      permission: 'granted',
      existing: sub,
    });
    session.user = 'u2';
    await client.resync('u2');
    store.set(PUSH_SYNCED_KEY, 'u2|x|y');
    await client.cleanupForSignOut();
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});
