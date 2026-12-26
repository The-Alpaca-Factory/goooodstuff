// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { useToast } from '../../src/store/toast';
import { ToastProvider } from '../../src/store/ToastContext';
import i18n from '../../src/i18n/i18n';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let api: ReturnType<typeof useToast>;
// Changes at once, as AuthProvider's ref does, before React renders
let liveUserId: string | null;
let forcedSignOutCount: number;

function Reader() {
  api = useToast();
  return null;
}

function render(userId: string | null) {
  const value = {
    authLoading: false,
    forcedSignOutCount,
    session: null,
    user: userId ? { id: userId, email: `${userId}@x.test` } : null,
    getUserId: () => liveUserId,
    dbProfile: null,
    dbStudio: null,
  } as unknown as AuthFakeValue;
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

function signIn(userId: string | null) {
  liveUserId = userId;
  render(userId);
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  liveUserId = null;
  forcedSignOutCount = 0;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('a toast and the signed-in User (#789)', () => {
  it.each([
    ['a sign-out', null],
    ['a User change', 'B'],
  ])('is cleared at %s', (_, next) => {
    signIn('A');
    act(() => api.showToast('for A'));
    signIn(next);
    expect(api.toast).toBeNull();
  });

  it('does not show when a late request of the earlier User ends', () => {
    signIn('A');
    const heldByA = api.showToast;
    signIn(null);
    signIn('B');
    act(() => heldByA('for A'));
    expect(api.toast).toBeNull();
  });

  it('stays for the same User', () => {
    signIn('A');
    act(() => api.showToast('for A'));
    signIn('A');
    expect(api.toast).toBe('for A');
  });

  it('shows the sign-out message, sent before React renders the sign-out', () => {
    signIn('A');
    const heldByA = api.showToast;
    liveUserId = null;
    act(() => heldByA('Signed out'));
    render(null);
    expect(api.toast).toBe('Signed out');
  });

  it('shows the sign-in message, sent before React renders the sign-in', () => {
    signIn(null);
    const heldByVisitor = api.showToast;
    liveUserId = 'A';
    act(() => heldByVisitor('Signed in'));
    render('A');
    expect(api.toast).toBe('Signed in');
  });

  it('shows the forced sign-out message once', () => {
    signIn('A');
    forcedSignOutCount = 1;
    signIn(null);
    expect(api.toast).toBe(i18n.t('common:signedOutExpired'));
    act(() => api.clearToast());
    signIn('B');
    expect(api.toast).toBeNull();
  });
});
