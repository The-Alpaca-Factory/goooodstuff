import { useSyncExternalStore } from 'react';
import { matchPath } from 'react-router-dom';

export const UPDATE_DISMISS_MS = 24 * 60 * 60 * 1000;
export const UPDATE_DISMISSED_KEY = 'goooodstuff_update_dismissed_v1';

export interface UpdateState {
  // A new worker is installed and waiting
  waiting: boolean;
  // Another tab applied the update, so this tab still runs old code
  reloadSuggested: boolean;
  dismissedAt: number | null;
  // A Transfer Slip is uploading, so a reload would lose it
  uploading: boolean;
}

// Pages where a reload would lose work or break a payment
const BUSY_PATTERNS = [
  '/listings/:slug/book',
  '/listings/:slug/review',
  '/listings/:slug/pay',
  '/host/new',
  '/host/import-next',
  '/host/:slug/edit',
  '/host/studio',
  '/host/verify',
  '/onboarding/host',
];

export function isBusyPath(pathname: string): boolean {
  return BUSY_PATTERNS.some((path) => matchPath(path, pathname) !== null);
}

export type UpdateNotice = 'update' | 'reload' | null;

export function getUpdateNotice(
  state: UpdateState,
  busy: boolean,
): UpdateNotice {
  if (busy || state.uploading) return null;
  if (state.reloadSuggested) return 'reload';
  if (state.waiting && state.dismissedAt === null) return 'update';
  return null;
}

// Close survives a reload and a new tab, so the 24 hours really count
export function readDismissedAt(
  storage: Pick<Storage, 'getItem'> | null = safeLocalStorage(),
): number | null {
  try {
    const value = Number(storage?.getItem(UPDATE_DISMISSED_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeDismissedAt(value: number | null) {
  try {
    const storage = safeLocalStorage();
    if (value === null) storage?.removeItem(UPDATE_DISMISSED_KEY);
    else storage?.setItem(UPDATE_DISMISSED_KEY, String(value));
  } catch {
    // Without storage the dismissal lasts until the next reload
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

let state: UpdateState = {
  waiting: false,
  reloadSuggested: false,
  dismissedAt: readDismissedAt(),
  uploading: false,
};
const listeners = new Set<() => void>();

function set(next: Partial<UpdateState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function getUpdateState(): UpdateState {
  return state;
}

export function markUpdateWaiting() {
  set({ waiting: true });
}

export function markReloadSuggested() {
  set({ reloadSuggested: true });
}

export function dismissUpdate(now: number = Date.now()) {
  writeDismissedAt(now);
  set({ dismissedAt: now });
}

export function setUpdateUploading(uploading: boolean) {
  set({ uploading });
}

// The message comes back on the next foreground check once 24 hours have passed
export function noteForeground(now: number = Date.now()) {
  if (
    state.dismissedAt !== null &&
    now - state.dismissedAt >= UPDATE_DISMISS_MS
  ) {
    writeDismissedAt(null);
    set({ dismissedAt: null });
  }
}

export function resetUpdateState() {
  state = {
    waiting: false,
    reloadSuggested: false,
    dismissedAt: readDismissedAt(),
    uploading: false,
  };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribe, getUpdateState, getUpdateState);
}
