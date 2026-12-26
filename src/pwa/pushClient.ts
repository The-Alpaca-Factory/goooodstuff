import { createApiClient, createPublicApiClient } from '../lib/notificationApi';
import { supabase } from '../lib/supabase';
import type { InstallPlatform } from './installPlatform';
import { detectStandalone, getInstallSnapshot } from './installState';
import { withTimeout } from '../utils/withTimeout';
import { readSignedInStoredUserId } from '../lib/staleAuthAnswers';
import { readStoredAuthUserId } from '../lib/storedAuthUser';

export type PushState =
  | 'unsupported'
  | 'needs-install'
  | 'off'
  | 'on'
  | 'blocked';

export const PUSH_CARD_CLOSED_KEY = 'goooodstuff_push_card_closed_until_v1';
export const PUSH_CARD_CLOSED_MS = 30 * 24 * 60 * 60 * 1000;
export const PUSH_SYNCED_KEY = 'goooodstuff_push_synced_v1';
export const SIGN_OUT_CLEANUP_MS = 2000;
const READY_TIMEOUT_MS = 10_000;

// src/services/pwaEvents.ts turns these into analytics events
export type PushEvent =
  | { type: 'card_shown'; surface: string }
  | { type: 'card_closed'; surface: string }
  | { type: 'guide_opened' }
  | { type: 'permission_requested'; surface: string }
  | {
      type: 'permission_result';
      surface: string;
      outcome: 'granted' | 'denied' | 'default';
    }
  | { type: 'enabled'; surface: string }
  | { type: 'disabled' };

export type PermissionValue = 'default' | 'granted' | 'denied';

export interface PushStateInput {
  statusEnabled: boolean;
  supported: boolean;
  platform: InstallPlatform;
  standalone: boolean;
  permission: PermissionValue;
  subscribed: boolean;
}

// iOS delivers push only to the Installed App, so a browser tab there needs the install guide first
export function derivePushState(s: PushStateInput): PushState {
  if (!s.statusEnabled) return 'unsupported';
  if (s.platform === 'ios' && !s.standalone) return 'needs-install';
  if (!s.supported) return 'unsupported';
  if (s.permission === 'denied') return 'blocked';
  if (s.permission === 'granted' && s.subscribed) return 'on';
  return 'off';
}

export interface PushCardInput {
  state: PushState;
  closedUntil: number;
  now: number;
  installCardVisible: boolean;
  consentPromptOpen: boolean;
}

// The offer shows only where one tap can turn push on, and never next to another prompt
export function shouldShowPushCard(s: PushCardInput): boolean {
  return (
    s.state === 'off' &&
    s.now >= s.closedUntil &&
    !s.installCardVisible &&
    !s.consentPromptOpen
  );
}

export type PageCardKind = 'offer' | 'install' | 'blocked';

// The Notifications page card ignores the 30-day close of the other cards: it has no close button (#687)
export function getPageCardKind(
  state: PushState,
  consentPromptOpen: boolean,
): PageCardKind | null {
  if (consentPromptOpen) return null;
  switch (state) {
    case 'off':
      return 'offer';
    case 'needs-install':
      return 'install';
    case 'blocked':
      return 'blocked';
    default:
      return null;
  }
}

export function readPushClosedUntil(
  storage: Pick<Storage, 'getItem'> | null,
): number {
  try {
    const value = Number(storage?.getItem(PUSH_CARD_CLOSED_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export interface SubscriptionLike {
  endpoint: string;
  options?: { applicationServerKey: ArrayBuffer | null };
  toJSON(): { keys?: Record<string, string> };
  unsubscribe(): Promise<boolean>;
}

export interface RegistrationLike {
  getNotifications?(): Promise<{ close(): void }[]>;
  pushManager: {
    getSubscription(): Promise<SubscriptionLike | null>;
    subscribe(options: {
      userVisibleOnly: boolean;
      applicationServerKey: Uint8Array<ArrayBuffer>;
    }): Promise<SubscriptionLike>;
  };
}

export interface PushApi {
  status(): Promise<{ enabled: boolean; publicKey: string | null }>;
  subscribe(body: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    deviceLabel: string | null;
  }): Promise<number>;
  unsubscribe(endpoint: string): Promise<number>;
}

export interface PushDeps {
  supported: () => boolean;
  platform: () => InstallPlatform;
  standalone: () => boolean;
  permission: () => PermissionValue;
  requestPermission: () => Promise<PermissionValue>;
  // Resolves with the registration, or null when none exists yet
  currentRegistration: () => Promise<RegistrationLike | null>;
  // Waits for the worker to be ready, and gives up after a while
  readyRegistration: () => Promise<RegistrationLike | null>;
  api: PushApi;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  deviceLabel: () => string | null;
  // The User of the saved Auth session, which all tabs share
  storedUserId: () => string | null;
  // The saved session's User, also when auth-js keeps this tab's session in memory and does not read it
  savedUserId?: () => string | null;
  clearBadge: () => void;
  now: () => number;
}

export type EnableResult =
  | { ok: true }
  | { ok: false; reason: 'denied' | 'dismissed' | 'failed'; message?: string };

// Not 'failed', so the next User sees no error about it
const STOPPED: EnableResult = { ok: false, reason: 'dismissed' };

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBody(sub: SubscriptionLike, label: string | null) {
  const keys = sub.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) return null;
  return {
    endpoint: sub.endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    deviceLabel: label,
  };
}

function sameKey(sub: SubscriptionLike, publicKey: string): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return true;
  const a = new Uint8Array(current);
  const b = base64UrlToBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function createPushClient(deps: PushDeps) {
  const listeners = new Set<(event: PushEvent) => void>();
  let statusPromise: ReturnType<PushApi['status']> | null = null;
  // Goes up at a sign-out or a User change, which ends the work that is under way
  let generation = 0;
  // The User this tab shows; another tab can be ahead of it
  let tabUserId: string | null = null;

  const emit = (event: PushEvent) => listeners.forEach((l) => l(event));

  // A failed read is not kept, so the next call asks again
  function getStatus() {
    statusPromise ??= deps.api.status().catch(() => {
      statusPromise = null;
      return { enabled: false, publicKey: null };
    });
    return statusPromise;
  }

  async function readState(): Promise<PushState> {
    const status = await getStatus();
    const supported = deps.supported();
    let subscribed = false;
    if (status.enabled && supported) {
      const reg = await deps.currentRegistration().catch(() => null);
      subscribed =
        (await reg?.pushManager.getSubscription().catch(() => null)) != null;
    }
    return derivePushState({
      statusEnabled: status.enabled,
      supported,
      platform: deps.platform(),
      standalone: deps.standalone(),
      permission: deps.permission(),
      subscribed,
    });
  }

  function readMarkerOwner(): string | null {
    try {
      return deps.storage?.getItem(PUSH_SYNCED_KEY)?.split('|')[0] ?? null;
    } catch {
      return null;
    }
  }

  function writeMarker(value: string) {
    try {
      deps.storage?.setItem(PUSH_SYNCED_KEY, value);
    } catch {
      // Storage can be blocked; the next start saves again
    }
  }

  async function save(
    sub: SubscriptionLike,
    userId: string,
    since: number,
  ): Promise<number> {
    const body = toBody(sub, deps.deviceLabel());
    if (!body) return 400;
    const status = await deps.api.subscribe(body);
    if (status >= 200 && status < 300 && since === generation) {
      writeMarker(fingerprint(sub, userId));
    }
    return status;
  }

  function fingerprint(sub: SubscriptionLike, userId: string) {
    return `${userId}|${sub.endpoint}|${sub.toJSON().keys?.auth ?? ''}`;
  }

  function savedByCurrentUser(userId: string | null): boolean {
    const owner = readMarkerOwner();
    return (
      owner !== null && (owner === userId || owner === deps.storedUserId())
    );
  }

  // The marker goes only when the phone's subscription is gone, so a failed removal runs again at the next start
  async function dropSubscription(): Promise<void> {
    try {
      if (deps.supported()) {
        const reg = await deps.currentRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub && !(await sub.unsubscribe())) return;
      }
      deps.storage?.removeItem(PUSH_SYNCED_KEY);
    } catch {
      // The marker stays
    }
  }

  // Shown messages can hold Booking details of the earlier User
  async function closeShown(): Promise<void> {
    deps.clearBadge();
    try {
      const reg = await deps.currentRegistration();
      (await reg?.getNotifications?.())?.forEach((n) => n.close());
    } catch {
      // Nothing to close without a registration
    }
  }

  // The User changed while enable() ran: the new subscription must not stay
  async function abandon(
    sub: SubscriptionLike,
    userId: string,
  ): Promise<EnableResult> {
    const owner = readMarkerOwner();
    // Another User saved this phone meanwhile, so the subscription is theirs
    if (!owner || owner === userId) {
      writeMarker(`${userId}|`);
      if (await sub.unsubscribe().catch(() => false)) await dropSubscription();
    }
    return STOPPED;
  }

  // Call from a tap only: the permission request opens here
  async function enable(
    surface: string,
    userId: string,
  ): Promise<EnableResult> {
    const since = generation;
    const changed = () => since !== generation;
    if (deps.permission() === 'default') {
      emit({ type: 'permission_requested', surface });
    }
    const permission =
      deps.permission() === 'granted'
        ? 'granted'
        : await deps.requestPermission();
    emit({ type: 'permission_result', surface, outcome: permission });
    if (permission === 'denied') return { ok: false, reason: 'denied' };
    if (permission !== 'granted') return { ok: false, reason: 'dismissed' };

    const { publicKey } = await getStatus();
    const reg = await deps.readyRegistration();
    if (changed()) return STOPPED;
    if (!publicKey || !reg) {
      return { ok: false, reason: 'failed', message: 'Push is not ready yet.' };
    }
    const fresh = () =>
      reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(publicKey),
      });
    try {
      let sub = await reg.pushManager.getSubscription();
      let created = false;
      // A subscription made with an older key cannot receive messages
      if (sub && !sameKey(sub, publicKey)) {
        await sub.unsubscribe();
        sub = null;
      }
      if (changed()) return STOPPED;
      if (!sub) {
        sub = await fresh();
        created = true;
      }
      if (changed()) return await abandon(sub, userId);
      let status = await save(sub, userId, since);
      // The push service gave this endpoint to another User: take a new one
      if (status === 409 && !changed()) {
        await sub.unsubscribe();
        sub = await fresh();
        created = true;
        if (changed()) return await abandon(sub, userId);
        status = await save(sub, userId, since);
      }
      if (changed()) return await abandon(sub, userId);
      if (status < 200 || status >= 300) {
        if (created) await sub.unsubscribe().catch(() => false);
        return { ok: false, reason: 'failed' };
      }
      emit({ type: 'enabled', surface });
      return { ok: true };
    } catch {
      return { ok: false, reason: 'failed' };
    }
  }

  async function disable(): Promise<boolean> {
    const reg = await deps.currentRegistration().catch(() => null);
    const sub = await reg?.pushManager.getSubscription().catch(() => null);
    if (!sub) return true;
    try {
      const status = await deps.api.unsubscribe(sub.endpoint);
      if (status < 200 || status >= 300) return false;
      await sub.unsubscribe();
      deps.storage?.removeItem(PUSH_SYNCED_KEY);
      emit({ type: 'disabled' });
      return true;
    } catch {
      return false;
    }
  }

  // Before the Auth session ends: removes the row and the phone's subscription, and waits at most 2 seconds
  async function cleanupForSignOut(): Promise<void> {
    generation += 1;
    const owner = readMarkerOwner();
    // This tab is late: the User who is signed in now saved the phone
    const late = tabUserId !== null && owner !== tabUserId;
    if (late && owner !== null && owner === deps.storedUserId()) return;
    const work = (async () => {
      if (!deps.supported()) return;
      const remove = async () => {
        const reg = await deps.currentRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (!sub) return;
        // Both run at once: an offline or silent Worker must not keep the phone subscribed
        const [, removed] = await Promise.allSettled([
          deps.api.unsubscribe(sub.endpoint),
          sub.unsubscribe(),
        ]);
        if (removed.status === 'fulfilled' && removed.value) {
          deps.storage?.removeItem(PUSH_SYNCED_KEY);
        }
      };
      await Promise.all([remove(), closeShown()]);
    })();
    await withTimeout(work, SIGN_OUT_CLEANUP_MS, undefined);
  }

  // The signed-in User ended or changed by any route (forced sign-out, refresh failure, another tab). The phone must stop
  // receiving the old User's messages; without a token the row stays, and the push service answers 404 or 410 on the next send.
  async function userChanged(
    previousUserId: string | null | undefined,
    userId: string | null,
  ): Promise<void> {
    tabUserId = userId;
    if (!previousUserId || previousUserId === userId) return;
    generation += 1;
    // A tab that learns of the change late must leave what the signed-in User saved meanwhile
    if (savedByCurrentUser(userId)) return;
    // Without a marker the next start would not know to try again
    if (!readMarkerOwner()) writeMarker(`${previousUserId}|`);
    await Promise.all([dropSubscription(), closeShown()]);
  }

  // At start-up, once the Auth session is known. The marker names the User who saved this phone. Another User, or none
  // (the session ended while the app was closed), means the subscription is not theirs: drop it and do not save, so the
  // phone never moves to a new User without a tap. The same User whose subscription the push service replaced saves again.
  async function resync(userId: string | null): Promise<void> {
    tabUserId = userId;
    const marker = deps.storage?.getItem(PUSH_SYNCED_KEY);
    if (!marker) return;
    const owner = marker.split('|')[0];
    if (owner !== userId) {
      // With full storage at start the tab has no User, and the saved session can still be this one's
      const unread = userId === null && owner === deps.savedUserId?.();
      if (unread || savedByCurrentUser(userId)) return;
      await Promise.all([dropSubscription(), closeShown()]);
      return;
    }
    if (!userId) return;
    if (!deps.supported() || deps.permission() !== 'granted') return;
    const since = generation;
    const status = await getStatus();
    if (!status.enabled) return;
    const reg = await deps.currentRegistration().catch(() => null);
    const sub = await reg?.pushManager.getSubscription().catch(() => null);
    if (!sub) return;
    if (marker === fingerprint(sub, userId)) return;
    if (since !== generation) return;
    await save(sub, userId, since).catch(() => undefined);
  }

  return {
    readState,
    enable,
    disable,
    cleanupForSignOut,
    userChanged,
    resync,
    subscribeEvents(listener: (event: PushEvent) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit,
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function browserSupportsPush(): boolean {
  return (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

const defaultApi: PushApi = {
  async status() {
    const res = await createPublicApiClient().api.push.status.$get();
    if (!res.ok) return { enabled: false, publicKey: null };
    return res.json();
  },
  async subscribe(body) {
    const res = await createApiClient(supabase).api.push.subscribe.$post({
      json: body,
    });
    return res.status;
  },
  async unsubscribe(endpoint) {
    const res = await createApiClient(supabase).api.push.unsubscribe.$post({
      json: { endpoint },
    });
    return res.status;
  },
};

function deviceLabel(): string | null {
  return navigator.platform || null;
}

export const pushClient = createPushClient({
  supported: browserSupportsPush,
  platform: () => getInstallSnapshot().platform,
  standalone: detectStandalone,
  permission: () =>
    typeof Notification === 'undefined' ? 'default' : Notification.permission,
  requestPermission: () => Notification.requestPermission(),
  currentRegistration: async () =>
    (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ??
    null,
  readyRegistration: () =>
    withTimeout<RegistrationLike | null>(
      navigator.serviceWorker.ready,
      READY_TIMEOUT_MS,
      null,
    ),
  api: defaultApi,
  storage: safeStorage(),
  deviceLabel,
  storedUserId: () => readSignedInStoredUserId(),
  savedUserId: () => readStoredAuthUserId(),
  clearBadge: clearAppBadge,
  now: () => Date.now(),
});

type Listener = () => void;
export interface PushSnapshot {
  state: PushState;
  closedUntil: number;
}

let snapshot: PushSnapshot = {
  state: 'unsupported',
  closedUntil: readPushClosedUntil(safeStorage()),
};
const listeners = new Set<Listener>();

function setSnapshot(next: PushSnapshot) {
  if (
    next.state === snapshot.state &&
    next.closedUntil === snapshot.closedUntil
  ) {
    return;
  }
  snapshot = next;
  listeners.forEach((l) => l());
}

export function getPushSnapshot(): PushSnapshot {
  return snapshot;
}

export function subscribePushState(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function refreshPushState(): Promise<void> {
  const state = await pushClient
    .readState()
    .catch(() => 'unsupported' as const);
  setSnapshot({ ...snapshot, state });
}

export function closePushCard(surface: string, now: number = Date.now()): void {
  const closedUntil = now + PUSH_CARD_CLOSED_MS;
  try {
    safeStorage()?.setItem(PUSH_CARD_CLOSED_KEY, String(closedUntil));
  } catch {
    // Storage can be blocked; the card then returns on the next visit
  }
  setSnapshot({ ...snapshot, closedUntil });
  pushClient.emit({ type: 'card_closed', surface });
}

export async function enablePush(
  surface: string,
  userId: string,
): Promise<EnableResult> {
  const result = await pushClient.enable(surface, userId);
  await refreshPushState();
  return result;
}

export async function disablePush(): Promise<boolean> {
  const ok = await pushClient.disable();
  await refreshPushState();
  return ok;
}

// The app icon badge shows unseen messages, so opening the app clears it
export function clearAppBadge(): void {
  (navigator as Navigator & { clearAppBadge?: () => Promise<void> })
    .clearAppBadge?.()
    .catch(() => undefined);
}
