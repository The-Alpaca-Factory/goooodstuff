import { useSyncExternalStore } from 'react';
import { matchPath } from 'react-router-dom';

export const UPDATE_DISMISS_MS = 24 * 60 * 60 * 1000;

export interface UpdateState {
  // A new worker is installed and waiting
  waiting: boolean;
  // Another tab applied the update, so this tab still runs old code
  reloadSuggested: boolean;
  dismissedAt: number | null;
}

// Pages where a reload would lose work or break a payment
const BUSY_PATTERNS = [
  '/listings/:slug/book',
  '/listings/:slug/review',
  '/listings/:slug/pay',
  '/host/new',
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
  if (busy) return null;
  if (state.reloadSuggested) return 'reload';
  if (state.waiting && state.dismissedAt === null) return 'update';
  return null;
}

let state: UpdateState = {
  waiting: false,
  reloadSuggested: false,
  dismissedAt: null,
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
  set({ dismissedAt: now });
}

// The message comes back on the next foreground check once 24 hours have passed
export function noteForeground(now: number = Date.now()) {
  if (
    state.dismissedAt !== null &&
    now - state.dismissedAt >= UPDATE_DISMISS_MS
  ) {
    set({ dismissedAt: null });
  }
}

export function resetUpdateState() {
  state = { waiting: false, reloadSuggested: false, dismissedAt: null };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribe, getUpdateState, getUpdateState);
}
