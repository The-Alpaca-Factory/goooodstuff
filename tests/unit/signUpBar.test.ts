// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: {
    authLoading: false,
    user: null as { id: string } | null,
    offlineUserId: null as string | null,
  },
  consent: null as unknown,
  analytics: false,
}));

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
}));
vi.mock('../../src/store/appStore', () => ({
  useProfileSlice: () => ({ analyticsConsent: mocks.consent }),
}));
vi.mock('../../src/services/analytics', () => ({
  isAnalyticsEnabled: () => mocks.analytics,
}));

import { SignUpBar } from '../../src/components/discover/SignUpBar';

let host: HTMLElement;
let root: Root | null = null;

async function render() {
  act(() => root?.unmount());
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () =>
    root!.render(createElement(MemoryRouter, null, createElement(SignUpBar))),
  );
}

const bar = () => host.querySelector('[data-signup-bar]');

beforeEach(() => {
  mocks.auth = { authLoading: false, user: null, offlineUserId: null };
  mocks.consent = null;
  mocks.analytics = false;
  sessionStorage.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
});

describe('SignUpBar', () => {
  it('offers a Visitor Log in and Sign up', async () => {
    await render();
    expect(
      [...host.querySelectorAll('a')].map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ]),
    ).toEqual([
      ['Log in', '/login'],
      ['Sign up', '/onboarding'],
    ]);
  });

  it.each([
    ['the sign-in check runs', { authLoading: true }],
    ['a User is signed in', { user: { id: 'u1' } }],
    ['a saved session waits for a connection', { offlineUserId: 'u1' }],
  ])('is hidden while %s', async (_name, auth) => {
    Object.assign(mocks.auth, auth);
    await render();
    expect(bar()).toBeNull();
  });

  it('waits for the answer to the analytics question', async () => {
    mocks.analytics = true;
    await render();
    expect(bar()).toBeNull();
    mocks.consent = { granted: false };
    await render();
    expect(bar()).not.toBeNull();
  });

  it('stays closed for the session', async () => {
    await render();
    await act(async () => host.querySelector('button')!.click());
    expect(bar()).toBeNull();
    await render();
    expect(bar()).toBeNull();
  });

  it('can be closed when browser storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await render();
    await act(async () => host.querySelector('button')!.click());
    expect(bar()).toBeNull();
  });
});
