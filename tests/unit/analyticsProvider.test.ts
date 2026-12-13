// @vitest-environment jsdom
import { createElement, act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

vi.mock('../../src/services/analytics', () => ({
  setAnalyticsConsent: (accepted: boolean) => calls.push(`consent:${accepted}`),
  track: (event: string) => calls.push(`track:${event}`),
  trackPageview: (path: string) => calls.push(`pageview:${path}`),
  identify: vi.fn(),
  reset: vi.fn(),
  isAnalyticsEnabled: () => true,
}));

import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { useAppActions } from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue as AuthContextValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';
import { createAnalyticsConsent } from '../../src/utils/analyticsConsent';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  isSupabaseConfigured: false,
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthContextValue;

let root: Root;
let container: HTMLDivElement;
let choose: (accepted: boolean) => void;

function FirstEffect() {
  const actions = useAppActions();
  choose = actions.setAnalyticsChoice;
  useEffect(() => {
    calls.push('child-effect');
  }, []);
  return null;
}

function mount() {
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(FirstEffect)),
        ),
      ),
    );
  });
}

beforeEach(() => {
  calls.length = 0;
  window.localStorage.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('analytics consent in AppStoreProvider', () => {
  it('gives the module a saved Accept before any child effect runs', () => {
    window.localStorage.setItem(
      'goooodstuff_poc_v1',
      JSON.stringify({ analyticsConsent: createAnalyticsConsent(true) }),
    );
    mount();
    expect(calls.indexOf('consent:true')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('consent:true')).toBeLessThan(
      calls.indexOf('child-effect'),
    );
  });

  it('starts unconsented for a visitor who was not asked yet', () => {
    mount();
    expect(calls[0]).toBe('consent:false');
  });

  it('sends the pageview and discover_viewed right after Accept on Discover', () => {
    window.history.pushState({}, '', '/discover?q=x');
    mount();
    calls.length = 0;
    act(() => choose(true));
    expect(calls.slice(0, 3)).toEqual([
      'consent:true',
      'pageview:/discover',
      'track:discover_viewed',
    ]);
  });

  it('sends nothing on Decline', () => {
    mount();
    calls.length = 0;
    act(() => choose(false));
    expect(calls.filter((c) => c.startsWith('pageview'))).toEqual([]);
    expect(calls[0]).toBe('consent:false');
  });
});
