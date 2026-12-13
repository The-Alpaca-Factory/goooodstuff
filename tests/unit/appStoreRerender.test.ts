// @vitest-environment jsdom
import { createElement, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppActions,
  useAppStore,
  useProfileSlice,
  useSavedSlice,
  type AppActions,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue as AuthContextValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';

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
let actions: AppActions;
let legacy: AppStoreContextValue;
let actionRenders: number;
let profileRenders: number;
let savedSlugs: string[];

function ActionsOnly() {
  actions = useAppActions();
  actionRenders += 1;
  return null;
}

function ProfileOnly() {
  useProfileSlice();
  profileRenders += 1;
  return null;
}

function SavedReader() {
  savedSlugs = useSavedSlice().savedSlugs;
  return null;
}

function Legacy() {
  legacy = useAppStore();
  return null;
}

function mount(children: ReactNode) {
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, children),
        ),
      ),
    );
  });
}

beforeEach(() => {
  window.localStorage.clear();
  actionRenders = 0;
  profileRenders = 0;
  container = document.createElement('div');
  root = createRoot(container);
  mount([
    createElement(ActionsOnly, { key: 'a' }),
    createElement(ProfileOnly, { key: 'p' }),
    createElement(SavedReader, { key: 's' }),
    createElement(Legacy, { key: 'l' }),
  ]);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('AppStore split contexts', () => {
  it('keeps action identities stable across state changes', () => {
    const before = actions;
    act(() => {
      actions.toggleSave('pottery-ari');
    });
    act(() => {
      actions.updateProfile({ name: 'Nok' });
    });
    expect(actions).toBe(before);
  });

  it('does not re-render action-only or unrelated consumers on state change', () => {
    const actionRendersBefore = actionRenders;
    const profileRendersBefore = profileRenders;
    act(() => {
      actions.toggleSave('pottery-ari');
    });
    expect(savedSlugs).toEqual(['pottery-ari']);
    expect(actionRenders).toBe(actionRendersBefore);
    expect(profileRenders).toBe(profileRendersBefore);
  });

  it('re-renders a consumer of the slice that changed', () => {
    const before = profileRenders;
    act(() => {
      actions.updateProfile({ name: 'Nok' });
    });
    expect(profileRenders).toBe(before + 1);
  });

  it('keeps useAppStore working and current', () => {
    act(() => {
      legacy.toggleSave('pottery-ari');
    });
    expect(legacy.isSaved('pottery-ari')).toBe(true);
    expect(legacy.savedSlugs).toEqual(['pottery-ari']);
  });

  it('persists to the same localStorage key', () => {
    act(() => {
      actions.toggleSave('pottery-ari');
    });
    const raw = window.localStorage.getItem('goooodstuff_poc_v1');
    expect(JSON.parse(raw ?? '{}').savedSlugs).toEqual(['pottery-ari']);
  });
});
