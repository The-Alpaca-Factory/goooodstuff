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

import { useAnalyticsConsent } from '../../src/store/useAnalyticsConsent';
import type { PersistedState } from '../../src/store/persistedState';
import { createAnalyticsConsent } from '../../src/utils/analyticsConsent';
import type { AnalyticsConsent } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let choose: (accepted: boolean) => void;
const setState = vi.fn();

function Probe(props: {
  consent: AnalyticsConsent | null;
  authLoading: boolean;
  userId?: string;
}) {
  choose = useAnalyticsConsent({
    analyticsConsent: props.consent,
    setState,
    authLoading: props.authLoading,
    userId: props.userId,
  }).setAnalyticsChoice;
  return null;
}

function mount(props: Parameters<typeof Probe>[0]) {
  act(() => root.render(createElement(Probe, props)));
}

beforeEach(() => {
  calls.length = 0;
  setState.mockReset();
  window.history.pushState({}, '', '/');
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useAnalyticsConsent', () => {
  it('syncs the analytics module with the saved choice', () => {
    mount({ consent: createAnalyticsConsent(true), authLoading: false });
    expect(calls).toContain('consent:true');
  });

  it('syncs false when not asked yet or declined', () => {
    mount({ consent: null, authLoading: false });
    mount({ consent: createAnalyticsConsent(false), authLoading: false });
    expect(calls).not.toContain('consent:true');
  });

  it('identifies a signed-in user and resets a signed-out one', () => {
    mount({ consent: null, authLoading: false, userId: 'u1' });
    expect(calls).toContain('identify:u1');
    mount({ consent: null, authLoading: false });
    expect(calls).toContain('reset');
  });

  it('waits for auth before identifying', () => {
    mount({ consent: null, authLoading: true, userId: 'u1' });
    expect(calls.some((c) => c.startsWith('identify'))).toBe(false);
    expect(calls).not.toContain('reset');
  });

  it('Accept on Discover sends the pageview only, then stores the choice', () => {
    window.history.pushState({}, '', '/discover');
    mount({ consent: null, authLoading: false });
    calls.length = 0;
    act(() => choose(true));
    expect(calls).toEqual(['consent:true', 'pageview:/discover']);
    const update = setState.mock.calls[0][0] as (
      s: PersistedState,
    ) => PersistedState;
    const next = update({ analyticsConsent: null } as PersistedState);
    expect(next.analyticsConsent?.choice).toBe('accepted');
  });

  it('Decline stores the choice and sends no pageview', () => {
    mount({ consent: null, authLoading: false });
    calls.length = 0;
    act(() => choose(false));
    expect(calls).toEqual(['consent:false']);
    const update = setState.mock.calls[0][0] as (
      s: PersistedState,
    ) => PersistedState;
    expect(update({} as PersistedState).analyticsConsent?.choice).toBe(
      'declined',
    );
  });
});
