// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

vi.mock('../../src/services/analytics', () => ({
  setAnalyticsConsent: (accepted: boolean) => calls.push(`consent:${accepted}`),
  track: (event: string) => calls.push(`track:${event}`),
  trackPageview: (path: string) => calls.push(`pageview:${path}`),
  identify: (id: string) => calls.push(`identify:${id}`),
  reset: () => calls.push('reset'),
}));

import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppActions,
  useProfileSlice,
  type AppActions,
  type ProfileSlice,
} from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'goooodstuff_poc_v1';
const signedOut = {
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthFakeValue;

let root: Root;
let actions: AppActions;
let profile: ProfileSlice;

function Reader() {
  actions = useAppActions();
  profile = useProfileSlice();
  return null;
}

function mount(auth: AuthFakeValue = signedOut) {
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

beforeEach(() => {
  calls.length = 0;
  window.localStorage.clear();
  window.history.pushState({}, '', '/');
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('analytics consent state', () => {
  it('is null until the visitor chooses', () => {
    mount();
    expect(profile.analyticsConsent).toBeNull();
  });

  it('stores Accept in state and in localStorage', () => {
    mount();
    act(() => actions.setAnalyticsChoice(true));
    expect(profile.analyticsConsent?.choice).toBe('accepted');
    expect(
      JSON.parse(window.localStorage.getItem(KEY)!).analyticsConsent,
    ).toEqual(profile.analyticsConsent);
  });

  it('stores Decline and sends no pageview', () => {
    mount();
    act(() => actions.setAnalyticsChoice(false));
    expect(profile.analyticsConsent?.choice).toBe('declined');
    expect(calls.some((c) => c.startsWith('pageview'))).toBe(false);
  });

  it('sends the pageview but not discover_viewed on other routes', () => {
    window.history.pushState({}, '', '/saved');
    mount();
    calls.length = 0;
    act(() => actions.setAnalyticsChoice(true));
    expect(calls).toContain('pageview:/saved');
    expect(calls).not.toContain('track:discover_viewed');
  });

  it('loads a saved choice', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        analyticsConsent: {
          choice: 'declined',
          at: '2026-01-01T00:00:00.000Z',
          version: 1,
        },
      }),
    );
    mount();
    expect(profile.analyticsConsent?.choice).toBe('declined');
    expect(calls[0]).toBe('consent:false');
  });

  it('ignores a saved choice from another consent version', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        analyticsConsent: {
          choice: 'accepted',
          at: '2026-01-01T00:00:00.000Z',
          version: 0,
        },
      }),
    );
    mount();
    expect(profile.analyticsConsent).toBeNull();
    expect(calls[0]).toBe('consent:false');
  });
});

describe('analytics identity', () => {
  it('resets when signed out, once auth has loaded', () => {
    mount();
    expect(calls).toContain('reset');
  });

  it('does nothing while auth is loading', () => {
    mount({ ...signedOut, authLoading: true } as AuthFakeValue);
    expect(calls).not.toContain('reset');
    expect(calls.some((c) => c.startsWith('identify'))).toBe(false);
  });

  it('identifies the signed-in user', () => {
    mount({
      ...signedOut,
      user: { id: 'u1', email: 'a@b.co' },
    } as unknown as AuthFakeValue);
    expect(calls).toContain('identify:u1');
    expect(calls).not.toContain('reset');
  });
});
