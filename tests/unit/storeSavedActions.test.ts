// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue as AuthContextValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'goooodstuff_poc_v1';

const auth = {
  isSupabaseConfigured: false,
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthContextValue;

let root: Root;
let store: AppStoreContextValue;

function Reader() {
  store = useAppStore();
  return null;
}

function mount() {
  root = createRoot(document.createElement('div'));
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

function saved() {
  return JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
}

beforeEach(() => {
  window.localStorage.clear();
  mount();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
});

describe('saved state', () => {
  it('keeps bookings out of localStorage', () => {
    act(() => store.toggleSave('a'));
    expect(Object.keys(saved()).sort()).toEqual([
      'analyticsConsent',
      'profile',
      'savedSlugs',
    ]);
  });
});

describe('toggleSave', () => {
  it('saves a slug', () => {
    act(() => store.toggleSave('a'));
    expect(store.savedSlugs).toEqual(['a']);
    expect(saved().savedSlugs).toEqual(['a']);
  });

  it('unsaves only that slug', () => {
    act(() => root.unmount());
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ savedSlugs: ['a', 'b', 'c'] }),
    );
    mount();
    act(() => store.toggleSave('b'));
    expect(store.savedSlugs).toEqual(['a', 'c']);
    expect(saved().savedSlugs).toEqual(['a', 'c']);
  });

  it('saves then unsaves the same slug in one mount', () => {
    act(() => store.toggleSave('a'));
    act(() => store.toggleSave('a'));
    expect(store.savedSlugs).toEqual([]);
    expect(saved().savedSlugs).toEqual([]);
  });

  it('keeps the saved list after a remount on the same localStorage', () => {
    act(() => {
      store.toggleSave('a');
      store.toggleSave('b');
    });
    act(() => root.unmount());
    mount();
    expect(store.savedSlugs).toEqual(['a', 'b']);
    expect(saved().savedSlugs).toEqual(['a', 'b']);
  });
});
